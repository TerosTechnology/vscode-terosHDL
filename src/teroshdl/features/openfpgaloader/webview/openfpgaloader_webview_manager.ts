import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as nunjucks from 'nunjucks';
import { Base_webview } from '../../base_webview';
import { OpenFPGALoaderManager, DeviceQuickPickItem, BoardQuickPickItem, SelectedDevice } from '../manager';
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';

export class OpenFPGALoader_webview_manager extends Base_webview {
    private openfpgaloader_manager: OpenFPGALoaderManager;

    constructor(
        context: vscode.ExtensionContext,
        multi_project_manager: Multi_project_manager,
        openfpgaloader_manager: OpenFPGALoaderManager
    ) {
        super(
            context,
            multi_project_manager,
            path.join(context.extensionPath, 'resources', 'webviews', 'openfpgaloader', 'index.html.nj'),
            'teroshdl.openfpgaloader',
            'openfpgaloader'
        );
        this.openfpgaloader_manager = openfpgaloader_manager;
    }

    public async create_webview(documentPath: string): Promise<void> {
        if (this.panel === undefined) {
            this.panel = vscode.window.createWebviewPanel(
                'openfpgaloader',
                'OpenFPGALoader',
                vscode.ViewColumn.One,
                {
                    enableScripts: true,
                    retainContextWhenHidden: true,
                    localResourceRoots: [vscode.Uri.file(path.join(this.context.extensionPath, 'resources'))]
                }
            );
        }
        this.panel.webview.html = this.get_webview_content(this.panel.webview);
        this.panel.webview.onDidReceiveMessage(this.onMessageReceived.bind(this));
    }

    public update(vscode_document: any): void {
        // No-op for now
    }

    public get_webview_content(webview: vscode.Webview): string {
        const template_path = path.join(this.context.extensionPath, 'resources', 'webviews', 'openfpgaloader', 'index.html.nj');
        const template_content = fs.readFileSync(template_path, 'utf-8');
        
        const env = new nunjucks.Environment();
        const html = env.renderString(template_content, {
            cspSource: webview.cspSource,
            root: webview.asWebviewUri(vscode.Uri.file(path.join(this.context.extensionPath, 'resources'))).toString()
        });

        return html;
    }

    private onMessageReceived(message: any): void {
        if (this.panel === undefined) return;

        switch (message.command) {
            case 'detect':
                this.handle_detect();
                break;
            case 'list_boards':
                this.handle_list_boards(message.device);
                break;
            case 'program':
                this.handle_program(message);
                break;
        }
    }

    private async handle_detect() {
        try {
            const devices = await this.openfpgaloader_manager.detect_for_webview();
            if (devices) {
                this.panel?.webview.postMessage({
                    command: 'update-devices',
                    devices: devices.map(d => ({ 
                        label: d.label, 
                        value: JSON.stringify({ family: d.family, model: d.model }) 
                    }))
                });
            } else {
                this.panel?.webview.postMessage({ command: 'status', message: 'No devices detected.', type: 'error' });
            }
        } catch (e) {
            this.panel?.webview.postMessage({ command: 'status', message: `Error: ${e}`, type: 'error' });
        }
    }

    private async handle_list_boards(device_json: string) {
        try {
            const device: SelectedDevice = JSON.parse(device_json);
            const boards = await this.openfpgaloader_manager.list_boards_for_webview(device);
            if (boards) {
                this.panel?.webview.postMessage({
                    command: 'update-boards',
                    boards: boards.map(b => ({ label: b.label, value: b.board.name }))
                });
            } else {
                this.panel?.webview.postMessage({ command: 'status', message: 'No boards found.', type: 'error' });
            }
        } catch (e) {
            this.panel?.webview.postMessage({ command: 'status', message: `Error: ${e}`, type: 'error' });
        }
    }

    private async handle_program(message: any) {
        try {
            const device: SelectedDevice = JSON.parse(message.device);
            const board_name = message.board;
            const file_name = message.fileName;

            const project = this.openfpgaloader_manager.get_project();
            if (!project) {
                this.panel?.webview.postMessage({ command: 'status', message: 'No project selected.', type: 'error' });
                return;
            }

            const files = await vscode.workspace.findFiles(`**/${file_name}`);
            if (files.length === 0) {
                this.panel?.webview.postMessage({ command: 'status', message: `File ${file_name} not found in workspace.`, type: 'error' });
                return;
            }

            await this.openfpgaloader_manager.load_bitstream_from_webview(device, board_name, files[0].fsPath, (percent) => {
                this.panel?.webview.postMessage({ command: 'progress', percent });
            });

            this.panel?.webview.postMessage({ command: 'status', message: 'Programming completed successfully!', type: 'success' });
        } catch (e) {
            this.panel?.webview.postMessage({ command: 'status', message: `Error: ${e}`, type: 'error' });
        }
    }
}
