import * as vscode from 'vscode';

import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';
import { t_loader_action_result } from 'colibri/project_manager/tool/common';
import { detectDevices } from 'colibri/project_manager/tool/openfpgaloader/deviceDetector';
import { listBoards, t_openfpgaloader_board } from 'colibri/project_manager/tool/openfpgaloader/boardDetector';
import { loadBitstreamStream } from 'colibri/project_manager/tool/openfpgaloader/bitstreamLoader';
import { t_openfpgaloader_config } from 'colibri/project_manager/tool/openfpgaloader/utils';

import { toolLogger } from '../../logger';

const SELECTED_DEVICE_KEY = 'openfpgaloader.selectedDevice';

// Bitstream formats accepted by openFPGALoader
export const BITSTREAM_EXTENSIONS = ['bit', 'bin', 'fs', 'jed', 'mcs', 'rbf', 'rpd', 'svf'];

export type SelectedDevice = {
    family: string;
    model: string;
    projectPath?: string;
};

export type DeviceQuickPickItem = vscode.QuickPickItem & {
    family: string;
    model: string;
};

export type BoardQuickPickItem = vscode.QuickPickItem & {
    board: t_openfpgaloader_board;
};

export type OpenFPGALoaderOptions = {
    frequency?: number;
    verbose?: boolean;
    verify?: boolean;
};

export type LoadRequest = {
    device?: SelectedDevice;
    boardName?: string;
    filePath?: string;
    options?: OpenFPGALoaderOptions;
    onProgress?: (percent: number) => void;
};

function isProjectNotSelected(error: unknown): boolean {
    return error instanceof Error && error.name === 'ProjectOperationError';
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function hasBitstreamExtension(filePath: string): boolean {
    const extension = filePath.split('.').pop()?.toLowerCase();
    return extension !== undefined && BITSTREAM_EXTENSIONS.includes(extension);
}

export class OpenFPGALoaderManager {
    constructor(
        private context: vscode.ExtensionContext,
        private manager: Multi_project_manager
    ) {
        this.registerCommands();
    }

    private registerCommands() {
        this.context.subscriptions.push(
            vscode.commands.registerCommand('teroshdl.devices.detect', () => this.detect()),
            vscode.commands.registerCommand('teroshdl.devices.load_bitstream', () => this.loadBitstream())
        );
    }

    public get_project() {
        return this.manager.get_selected_project();
    }

    private get_tool_context() {
        const project = this.manager.get_selected_project();
        return {
            project,
            config: project.get_config().tools.openfpgaloader,
            cwd: project.projectDiskPath
        };
    }

    private report_error(message: string) {
        toolLogger.appendLine(`Error: ${message}`);
        vscode.window.showErrorMessage(`OpenFPGALoader: ${message}`);
    }

    private report_exception(error: unknown) {
        if (isProjectNotSelected(error)) {
            vscode.window.showWarningMessage('OpenFPGALoader: you must first select a project.');
            return;
        }
        this.report_error(errorMessage(error));
    }

    ////////////////////////////////////////////////////////////////////////////
    // Detection
    ////////////////////////////////////////////////////////////////////////////
    /**
     * Runs openFPGALoader --detect and returns one item per detected device.
     * Returns undefined when the detection failed (the error is already reported).
     */
    public async get_detected_devices(): Promise<DeviceQuickPickItem[] | undefined> {
        const { config, cwd } = this.get_tool_context();

        toolLogger.appendLine('OpenFPGALoader: detecting devices...');
        toolLogger.show();

        const result = await detectDevices(config, cwd);

        if (!result.successful) {
            this.report_error(result.msg);
            return undefined;
        }

        const items: DeviceQuickPickItem[] = [];
        for (const board of result.board_list) {
            for (const model of board.part_list) {
                items.push({
                    label: `${board.family} — ${model}`,
                    description: 'Detected device',
                    family: board.family,
                    model
                });
            }
        }
        return items;
    }

    public async detect(): Promise<void> {
        try {
            const items = await this.get_detected_devices();
            if (items === undefined) {
                return;
            }

            if (items.length === 0) {
                vscode.window.showInformationMessage('OpenFPGALoader: no devices were found.');
                return;
            }

            const selected = await vscode.window.showQuickPick(items, {
                placeHolder: 'Select the detected device'
            });

            if (!selected) {
                return;
            }

            const device: SelectedDevice = {
                family: selected.family,
                model: selected.model,
                projectPath: this.get_project().projectDiskPath
            };

            await this.context.globalState.update(SELECTED_DEVICE_KEY, device);

            vscode.window.showInformationMessage(`Device selected: ${selected.family} — ${selected.model}`);
            toolLogger.appendLine(`Device selected: ${selected.family} — ${selected.model}`);
        } catch (error) {
            this.report_exception(error);
        }
    }

    ////////////////////////////////////////////////////////////////////////////
    // Boards
    ////////////////////////////////////////////////////////////////////////////
    /**
     * Returns the boards supported by openFPGALoader.
     * Returns undefined when the list could not be obtained (the error is already reported).
     */
    public async get_board_items(device?: SelectedDevice): Promise<BoardQuickPickItem[] | undefined> {
        const { config, cwd } = this.get_tool_context();

        const boardsResult = await listBoards(config, cwd);

        if (!boardsResult.successful) {
            this.report_error(boardsResult.msg);
            return undefined;
        }

        return boardsResult.board_list.map(board => ({
            label: board.name,
            description: `Cable: ${board.cable || 'Not specified'}`,
            detail: device ? `Detected FPGA: ${device.family} — ${device.model}` : undefined,
            board
        }));
    }

    ////////////////////////////////////////////////////////////////////////////
    // Load
    ////////////////////////////////////////////////////////////////////////////
    public async select_bitstream_file(): Promise<string | undefined> {
        const bitstream = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            // The tools write the bitstream in the project build folder
            defaultUri: vscode.Uri.file(this.get_project().projectDiskPath),
            openLabel: 'Select bitstream',
            filters: {
                Bitstream: BITSTREAM_EXTENSIONS
            }
        });

        if (!bitstream || bitstream.length === 0) {
            return undefined;
        }
        return bitstream[0].fsPath;
    }

    /**
     * Loads a bitstream. Whatever is not given in the request is asked to the user.
     * Returns undefined if the user cancelled one of the selections, otherwise the
     * result of the operation. Errors are reported to the user before returning.
     */
    public async loadBitstream(request: LoadRequest = {}): Promise<t_loader_action_result | undefined> {
        const result = await this.run_load(request);
        if (result !== undefined && !result.successful) {
            this.report_error(result.msg);
        }
        return result;
    }

    private async run_load(request: LoadRequest): Promise<t_loader_action_result | undefined> {
        try {
            const { config, project } = this.get_tool_context();

            // Detecting is optional: openFPGALoader only needs the board (-b) to load a
            // bitstream, and --detect only works with the default cable. The detected
            // device is just shown as a hint when choosing the board.
            let selectedDevice = request.device;
            if (selectedDevice === undefined) {
                const storedDevice = this.context.globalState.get<SelectedDevice>(SELECTED_DEVICE_KEY);
                if (storedDevice?.projectPath === project.projectDiskPath) {
                    selectedDevice = storedDevice;
                }
            }

            toolLogger.appendLine('OpenFPGALoader: checking supported boards...');
            toolLogger.show();

            const boardItems = await this.get_board_items(selectedDevice);
            if (boardItems === undefined) {
                return undefined;
            }

            if (boardItems.length === 0) {
                return { successful: false, msg: 'no supported boards were found.' };
            }

            let board: t_openfpgaloader_board | undefined;
            if (request.boardName !== undefined) {
                board = boardItems.find(item => item.board.name === request.boardName)?.board;
                if (board === undefined) {
                    return { successful: false, msg: `unknown board "${request.boardName}".` };
                }
            } else {
                board = (await vscode.window.showQuickPick(boardItems, {
                    placeHolder: 'Select the board you want to program'
                }))?.board;
            }

            if (board === undefined) {
                return undefined;
            }

            const filePath = request.filePath ?? await this.select_bitstream_file();
            if (filePath === undefined) {
                return undefined;
            }

            if (!hasBitstreamExtension(filePath)) {
                return { successful: false, msg: 'unsupported bitstream file extension.' };
            }

            const result = await this.run_openfpgaloader(config, board, filePath, request);

            if (result.successful) {
                toolLogger.appendLine(`Bitstream loaded successfully to ${board.name}.`);
                vscode.window.showInformationMessage(`OpenFPGALoader: bitstream loaded to ${board.name}`);
            }
            return result;
        } catch (error) {
            if (isProjectNotSelected(error)) {
                vscode.window.showWarningMessage('OpenFPGALoader: you must first select a project.');
                return undefined;
            }
            return { successful: false, msg: errorMessage(error) };
        }
    }

    private run_openfpgaloader(
        config: t_openfpgaloader_config,
        board: t_openfpgaloader_board,
        filePath: string,
        request: LoadRequest
    ): Thenable<t_loader_action_result> {
        toolLogger.appendLine(`OpenFPGALoader: loading ${filePath} into ${board.name}...`);

        return vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: `Loading bitstream to ${board.name}`,
                cancellable: true
            },
            (progress, token) => new Promise<t_loader_action_result>((resolve) => {
                const child = loadBitstreamStream(
                    config,
                    board.name,
                    filePath,
                    {
                        cable: board.cable || undefined,
                        verify: request.options?.verify ?? false,
                        reset: false,
                        freq: request.options?.frequency,
                        verbose: request.options?.verbose
                    },
                    (output) => toolLogger.append(output),
                    (loadResult) => resolve(loadResult),
                    (percent) => {
                        progress.report({ message: `${percent}%` });
                        request.onProgress?.(percent);
                    }
                );

                token.onCancellationRequested(() => {
                    child?.kill();
                    resolve({ successful: false, msg: 'bitstream load cancelled.' });
                });
            })
        );
    }
}
