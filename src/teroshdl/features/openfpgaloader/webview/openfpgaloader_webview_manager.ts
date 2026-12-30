import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as nunjucks from 'nunjucks';
import { randomBytes } from 'crypto';
import { Base_webview } from '../../base_webview';
import { OpenFPGALoaderManager, SelectedDevice } from '../manager';
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';

type StatusType = 'info' | 'success' | 'error';

type ProgramMessage = {
    command: 'program';
    device?: string;
    board?: string;
    filePath?: string;
    options?: {
        frequency?: number;
        verbose?: boolean;
        verify?: boolean;
    };
};

export class OpenFPGALoader_webview_manager extends Base_webview {
    private openfpgaloader_manager: OpenFPGALoaderManager;
    private current_device: SelectedDevice | undefined;
    private programming = false;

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

    private get_resources_path(): string {
        return path.join(this.context.extensionPath, 'resources', 'webviews', 'openfpgaloader');
    }

    public async create_webview(_documentPath: string): Promise<void> {
        if (this.panel !== undefined) {
            this.panel.reveal();
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'openfpgaloader',
            'OpenFPGALoader',
            vscode.ViewColumn.Beside,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: [vscode.Uri.file(this.get_resources_path())]
            }
        );
        this.panel = panel;

        panel.onDidDispose(() => {
            this.panel = undefined;
        }, null, this.context.subscriptions);

        panel.webview.onDidReceiveMessage(
            (message) => this.on_message_received(message),
            null,
            this.context.subscriptions
        );

        panel.webview.html = this.get_webview_content(panel.webview);
    }

    public update(_vscode_document: unknown): void {
        // The programmer does not depend on the active document
    }

    public get_webview_content(webview: vscode.Webview): string {
        const template_path = path.join(this.get_resources_path(), 'index.html.nj');
        const template_content = fs.readFileSync(template_path, 'utf-8');

        const root = webview.asWebviewUri(vscode.Uri.file(this.get_resources_path())).toString();

        return new nunjucks.Environment().renderString(template_content, {
            cspSource: webview.cspSource,
            nonce: randomBytes(16).toString('base64'),
            root
        });
    }

    private post_message(message: object) {
        this.panel?.webview.postMessage(message);
    }

    private post_status(message: string, type: StatusType) {
        this.post_message({ command: 'status', message, type });
    }

    private async on_message_received(message: { command: string, [key: string]: unknown }) {
        try {
            switch (message.command) {
                case 'detect':
                    await this.handle_detect();
                    break;
                case 'list_boards':
                    await this.handle_list_boards(message.device as string | undefined);
                    break;
                case 'program':
                    await this.handle_program(message as ProgramMessage);
                    break;
                case 'open_file_dialog':
                    await this.handle_open_file_dialog();
                    break;
                case 'refresh':
                    await this.handle_refresh();
                    break;
            }
        } catch (e) {
            this.post_status(`Error: ${e instanceof Error ? e.message : String(e)}`, 'error');
        }
    }

    private parse_device(device_json: string | undefined): SelectedDevice | undefined {
        if (!device_json) {
            return undefined;
        }
        const device = JSON.parse(device_json) as SelectedDevice;
        return { family: device.family, model: device.model };
    }

    private async handle_open_file_dialog() {
        const file_path = await this.openfpgaloader_manager.select_bitstream_file();
        if (file_path !== undefined) {
            this.post_message({ command: 'file_selected', path: file_path });
        }
    }

    private async handle_refresh() {
        await this.handle_detect();
        await this.handle_list_boards(
            this.current_device ? JSON.stringify(this.current_device) : undefined
        );
    }

    private async handle_detect() {
        const devices = await this.openfpgaloader_manager.get_detected_devices();
        if (devices === undefined) {
            this.post_status('Device detection failed. Check the TerosHDL output for details.', 'error');
            return;
        }

        this.post_message({
            command: 'update-devices',
            devices: devices.map(d => ({
                label: d.label,
                value: JSON.stringify({ family: d.family, model: d.model })
            }))
        });

        if (devices.length === 0) {
            this.post_status('No devices detected. You can still choose a board and program it.', 'info');
        } else {
            this.post_status('Devices detected.', 'success');
        }
    }

    private async handle_list_boards(device_json: string | undefined) {
        const device = this.parse_device(device_json);
        this.current_device = device;

        const boards = await this.openfpgaloader_manager.get_board_items(device);
        if (boards === undefined) {
            this.post_status('Unable to list the supported boards.', 'error');
            return;
        }

        this.post_message({
            command: 'update-boards',
            boards: boards.map(b => ({ label: b.label, value: b.board.name }))
        });
    }

    private async handle_program(message: ProgramMessage) {
        if (this.programming) {
            this.post_status('A bitstream is already being loaded.', 'error');
            return;
        }

        if (!message.board) {
            this.post_status('No board selected.', 'error');
            return;
        }

        if (!message.filePath) {
            this.post_status('No bitstream file selected.', 'error');
            return;
        }

        const frequency = message.options?.frequency;
        if (frequency !== undefined && (!Number.isFinite(frequency) || frequency <= 0)) {
            this.post_status('JTAG frequency must be a positive number.', 'error');
            return;
        }

        this.programming = true;
        try {
            const device = this.parse_device(message.device);
            if (device !== undefined) {
                this.current_device = device;
            }

            const result = await this.openfpgaloader_manager.loadBitstream({
                device,
                boardName: message.board,
                filePath: message.filePath,
                options: message.options,
                onProgress: (percent) => this.post_message({ command: 'progress', percent })
            });

            if (result === undefined) {
                this.post_status('Programming cancelled.', 'info');
            } else if (result.successful) {
                this.post_status('Programming completed successfully!', 'success');
            } else {
                this.post_status(`Programming failed: ${result.msg}`, 'error');
            }
        } finally {
            this.programming = false;
            this.post_message({ command: 'done' });
        }
    }
}
