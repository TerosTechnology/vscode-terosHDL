// Copyright 2023
// Carlos Alberto Ruiz Naranjo [carlosruiznaranjo@gmail.com]
// Ismael Perez Rojo [ismaelprojo@gmail.com]
//
// This file is part of TerosHDL
//
// Colibri is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Colibri is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with TerosHDL.  If not, see <https://www.gnu.org/licenses/>.

import * as vscode from 'vscode';
import {spawn} from 'child_process';
import { Base_webview } from '../web';
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';
import * as path_lib from 'path';
import { globalLogger } from '../../logger';
import * as utils from '../utils/utils';
import { get_os } from 'colibri/process/utils';
import { OS } from 'colibri/process/common';
import * as file_utils from 'colibri/utils/file_utils';
import { e_tools_general_waveform_viewer } from 'colibri/config/config_declaration';
import { OpenFPGALoaderManager } from '../openfpgaloader/manager';
import { OpenFPGALoader_webview_manager } from '../openfpgaloader/webview/openfpgaloader_webview_manager';


export class Comander {

    private manager: Multi_project_manager;
    private report_webview: Base_webview;
    private openfpgaloader_webview: OpenFPGALoader_webview_manager;

    constructor(context: vscode.ExtensionContext, manager: Multi_project_manager, openfpgaloader_manager: OpenFPGALoaderManager) {
        this.manager = manager;
        this.report_webview = new Base_webview(context, manager, '', '', '');
        this.openfpgaloader_webview = new OpenFPGALoader_webview_manager(context, manager, openfpgaloader_manager);
    }


    public init() {
        vscode.commands.registerCommand("teroshdl.open", (ags) => this.open_file(ags));
        vscode.commands.registerCommand("teroshdl.waveform", (ags) => this.open_waveform(ags));
        vscode.commands.registerCommand("teroshdl.openwebview", (ags) => this.open_webview(ags, this.report_webview));
        vscode.commands.registerCommand("teroshdl.openfpgaloader", (ags) => this.open_fpgaloader(ags));
    }

    private open_fpgaloader(args: any) {
        this.openfpgaloader_webview.create_webview(args);
    }

    private open_file(args: vscode.Uri) {
        globalLogger.info(`Opening the file: ${args.fsPath}`);
        vscode.workspace.openTextDocument(args).then(doc => {
            vscode.window.showTextDocument(doc);
        });
    }

    private async open_waveform(args: vscode.Uri) {
        if (!args || !file_utils.check_if_path_exist(args.fsPath) || !file_utils.check_if_file(args.fsPath)) {
            vscode.window.showInformationMessage(`Waveform file not found`);
            return;
        }

        const config = utils.getConfig(this.manager);
        const file_path = args.fsPath;
        globalLogger.info(`Opening the waveform: ${file_path}`);

        // Decide which viewer to open explicitly based on configuration.
        const extension = await vscode.extensions.getExtension('lramseyer.vaporview');

        // 1) VaporView (extension)
        if (config.tools.general.waveform_viewer === e_tools_general_waveform_viewer.vaporView) {
            if (extension && extension.isActive) {
                await vscode.commands.executeCommand('vaporview.openFile', args);
                return;
            }
            else {
                vscode.window.showInformationMessage(`VaporView extension not available or not active.`);
                return;
            }
        }

        // 2) Tool GUI (simulator built-in or tool-provided viewer)
        if (config.tools.general.waveform_viewer === e_tools_general_waveform_viewer.tool) {
            const selectedTool = config.tools.general.select_tool;
            // Typical implementations:
            // - For simulators that open their own GUI (ModelSim/Questa, Vivado, etc.)
            //   ensure the simulator was launched with GUI flags during the run.
            // - For simulators that generate VCD/FSDB/LXT files, open the file with
            //   the appropriate viewer (or a dedicated extension).
            // Here we show an informational message and log the intent.
            globalLogger.info(`Tool GUI requested for simulator: ${selectedTool}. No handler implemented.`);
            vscode.window.showInformationMessage(`Tool GUI selected for '${selectedTool}'. No handler implemented.`);
            return;
        }

        // 3) GTKWave (external binary)
        if (config.tools.general.waveform_viewer === e_tools_general_waveform_viewer.gtkwave) {
            let gtkwave_binary = "gtkwave";
            const os_i = get_os();
            if (os_i === OS.WINDOWS) {
                gtkwave_binary = "gtkwave.exe";
            }

            let gtkwave_path = "";
            let base_path = config.tools.general.gtkwave_installation_path;
            if (base_path !== "") {
                gtkwave_path = path_lib.join(base_path, gtkwave_binary);
            }
            else {
                gtkwave_path = gtkwave_binary;
            }
            const extra_arguments = config.tools.general.gtkwave_extra_arguments;

            let command = `${gtkwave_path} ${file_path} ${extra_arguments}`;
            // shelljs.exec(command, { async: true });
            spawn(command, {
                shell: true,
                stdio: 'inherit'
            });
        }
        else {
            // If the user selected 'tool' (simulator) or nothing matched, do not
            // attempt to run GTKWave implicitly.
            vscode.window.showInformationMessage(`No external waveform viewer selected or available.`);
        }
    }

    private open_webview(args: string, webview: Base_webview) {
        webview.create_webview(args);
    }

}