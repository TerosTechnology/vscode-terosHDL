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
import * as element from './element';
import * as utils from '../utils';
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';
import * as path_lib from 'path';
import { open_file } from '../../utils/utils';
import { BaseView } from '../baseView';
import { e_viewType } from '../common';
import { SourcetDecorator } from './element';
import { SourceDragAndDropController } from './dragAndDropController';
import { addExternalFiles } from './externalFiles';
import { pickToplevel, suggestToplevel } from './toplevel';
import { e_project_type, e_source_type } from 'colibri/project_manager/common';
import { getQsysPath } from 'colibri/project_manager/tool/quartus/utils';
import { Project_manager } from 'colibri/project_manager/project_manager';
import { spawn } from 'child_process';

enum e_element {
    SOURCE,
    LIBRARY
}

const ELEMENT_LIST: (vscode.QuickPickItem & { type: e_element })[] = [
    {
        type: e_element.SOURCE,
        label: 'Source',
        description: 'Recommended',
        detail: 'Add your design and testbench files to the project.'
    },
    {
        type: e_element.LIBRARY,
        label: 'Library',
        detail: 'Create an empty library. You only need it if your code uses more than one.'
    }
];

enum e_source_origin {
    SELECT_FILES,
    HDL_IN_DIRECTORY,
    ALL_IN_DIRECTORY,
    CSV,
    VUNIT
}

const SOURCE_ORIGIN_LIST: (vscode.QuickPickItem & { type: e_source_origin })[] = [
    {
        type: e_source_origin.SELECT_FILES,
        label: 'Select files...',
        description: 'Recommended',
        detail: 'Choose one or more files from your computer.'
    },
    {
        type: e_source_origin.HDL_IN_DIRECTORY,
        label: 'Add all HDL files from a directory and subdirectories',
        detail: 'Search for VHDL, Verilog and SystemVerilog files.'
    },
    {
        type: e_source_origin.ALL_IN_DIRECTORY,
        label: 'Add all files from a directory',
        detail: 'Add every file, including the subdirectories and the files that are not HDL.'
    },
    {
        type: e_source_origin.CSV,
        label: 'Load from list of files',
        detail: 'Read a CSV file with one source per line and, if needed, its library.'
    },
    {
        type: e_source_origin.VUNIT,
        label: 'Load from VUnit run.py',
        detail: 'Take the source files from a VUnit script.'
    }
];

export class Source_manager extends BaseView {
    private tree: element.ProjectProvider;
    private project_manager: Multi_project_manager;
    private treeView: vscode.TreeView<element.Source_tree_element> | undefined;

    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    // Constructor
    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    constructor(context: vscode.ExtensionContext, manager: Multi_project_manager) {
        super(e_viewType.SOURCE);

        this.set_commands();

        this.project_manager = manager;
        this.tree = new element.ProjectProvider(manager);

        const provider = new SourcetDecorator();
        context.subscriptions.push(vscode.window.registerFileDecorationProvider(provider));

        const dragAndDropController = new SourceDragAndDropController(this.project_manager);

        this.treeView = vscode.window.createTreeView(
            element.ProjectProvider.getViewID(),
            {
                treeDataProvider: this.tree as unknown as element.BaseTreeDataProvider<element.Source_tree_element>,
                dragAndDropController: dragAndDropController,
                showCollapseAll: true,
                canSelectMany: true
            }
        );
        context.subscriptions.push(this.treeView);
    }

    set_commands() {
        vscode.commands.registerCommand('teroshdl.view.source.search', () => this.search());
        vscode.commands.registerCommand('teroshdl.view.source.save_project', () => this.save_project());
        vscode.commands.registerCommand('teroshdl.view.source.select_toplevel', (item) => this.select_top(item));
        vscode.commands.registerCommand('teroshdl.view.source.add', async () => await this.add());
        vscode.commands.registerCommand('teroshdl.view.source.add_from_explorer',
            async (uri?: vscode.Uri, selectedUris?: vscode.Uri[]) => await this.addFromExplorer(uri, selectedUris)
        );
        vscode.commands.registerCommand('teroshdl.view.source.add_source_to_library', (item) =>
            this.add_source_to_library(item)
        );
        vscode.commands.registerCommand('teroshdl.view.source.delete_library',
            (item, selectedItems?: element.Source_tree_element[]) =>
                this.delete_library(selectedItems?.length ? selectedItems : [item])
        );
        vscode.commands.registerCommand('teroshdl.view.source.delete_source',
            (item, selectedItems?: element.Source_tree_element[]) =>
                this.delete_source(selectedItems?.length ? selectedItems : [item])
        );
        vscode.commands.registerCommand('teroshdl.view.source.open', (item) => this.openSource(item));
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    // Project
    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    async openSource(name: string) {
        const fileExtension = path_lib.extname(name);

        const prj = this.project_manager.get_selected_project();
        const prjType = prj.getProjectType();
        if (prjType === e_project_type.QUARTUS && (fileExtension === '.ip' || fileExtension === '.qsys')) {
            const config = prj.get_config();
            const pathBin = path_lib.join(getQsysPath(config), 'qsys-edit');

            const qPath = prj.projectDiskPath.replace('.qsf', '.qpf');
            const cmd = `${pathBin} ${name} --quartus-project=${qPath}`;
            // shelljs.exec(cmd, { async: true });
            spawn(cmd, {
                shell: true,
                stdio: 'inherit'
            });
        } else {
            open_file(vscode.Uri.file(name));
        }
    }

    async search() {
        await vscode.commands.executeCommand(element.ProjectProvider.getViewID() + '.focus');
        await vscode.commands.executeCommand('list.find');
    }

    async save_project() {
        try {
            const prj = this.project_manager.get_selected_project();
            const output_path = await utils.get_save_dialog('Save project', 'Save', []);
            if (output_path !== '') {
                prj.save_edam_yaml(output_path);
            }
        } catch (error) {}
    }

    async add() {
        const prj = this.getSelectedProject();
        if (prj === undefined) {
            return;
        }
        try {
            const element_type = await vscode.window.showQuickPick(ELEMENT_LIST, {
                placeHolder: 'What do you want to add?'
            });

            if (element_type?.type === e_element.SOURCE) {
                await this.addSources(prj);
                suggestToplevel(prj);
            } else if (element_type?.type === e_element.LIBRARY) {
                const logical_name = await utils.get_from_input_box('Add new library', 'Library name');
                if (logical_name !== undefined) {
                    prj.add_logical(logical_name);
                }
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Could not add to the project: ${String(error)}`);
        }
    }

    /**
     * Add the files selected in the explorer of VSCode. Without a selection it uses the file of the active editor.
    **/
    async addFromExplorer(uri?: vscode.Uri, selectedUris?: vscode.Uri[]) {
        const prj = this.getSelectedProject();
        if (prj === undefined) {
            return;
        }
        const target = uri ?? vscode.window.activeTextEditor?.document.uri;
        const uris = (selectedUris?.length ? selectedUris : [target])
            .filter((inst): inst is vscode.Uri => inst?.scheme === 'file');
        if (uris.length === 0) {
            vscode.window.showWarningMessage('Select a file in the explorer first.');
            return;
        }
        try {
            const count = await addExternalFiles(prj, uris, '');
            if (count > 0) {
                vscode.window.showInformationMessage(
                    `Added ${count === 1 ? '1 file' : `${count} files`} to the project ${prj.get_name()}.`);
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Could not add to the project: ${String(error)}`);
        }
    }

    /**
     * Get the selected project. If there isn't one, tell the user what to do.
    **/
    private getSelectedProject(): Project_manager | undefined {
        try {
            return this.project_manager.get_selected_project();
        } catch (error) {
            if (this.project_manager.get_projects().length > 0) {
                vscode.window.showWarningMessage('Select a project in the Projects view first.');
            } else {
                this.suggestAddProject();
            }
            return undefined;
        }
    }

    private async suggestAddProject() {
        const ADD_PROJECT = 'Add project';
        const answer = await vscode.window.showWarningMessage(
            'You need to add a project first.', ADD_PROJECT
        );
        if (answer === ADD_PROJECT) {
            await vscode.commands.executeCommand('teroshdl.view.project.add');
        }
    }

    private async addSources(prj: Project_manager) {
        const origin = await vscode.window.showQuickPick(SOURCE_ORIGIN_LIST, {
            placeHolder: 'How do you want to add the source files?'
        });
        if (origin === undefined) {
            return;
        }

        if (origin.type === e_source_origin.SELECT_FILES) {
            await utils.add_sources_from_open_dialog(prj, '');
        }
        else if (origin.type === e_source_origin.CSV) {
            const csv_path = await utils.get_from_open_dialog(
                'Add from CSV',
                false,
                true,
                false,
                'Select CSV file',
                { 'CSV file (*.csv, *.CSV)': ['csv', 'CSV'] }
            );
            if (csv_path.length !== 0) {
                prj.add_file_from_csv(csv_path[0], true);
            }
        }
        else if (origin.type === e_source_origin.VUNIT) {
            vscode.window.showInformationMessage(
                'If you use Watcher Feature you can add sources from VUnit run.py and VUnit will be updated automatically: https://terostechnology.github.io/terosHDLdoc/docs/project_configuration/watcher'
            );
            await utils.add_sources_from_vunit(prj, true);
        }
        else if (origin.type === e_source_origin.HDL_IN_DIRECTORY) {
            await utils.add_sources_from_directory_and_subdirectories(prj, true);
        }
        else if (origin.type === e_source_origin.ALL_IN_DIRECTORY) {
            await utils.add_sources_from_directory_and_subdirectories(prj, false);
        }
    }

    async add_source_to_library(item: element.Source_tree_element) {
        try {
            const prj = this.project_manager.get_selected_project();
            await utils.add_sources_from_open_dialog(prj, item.get_logical_name());
            suggestToplevel(prj);
        } catch (error) {}
    }

    private getCommandSelection(
        item: element.Source_tree_element | element.Source_tree_element[]
    ): element.Source_tree_element[] {
        const items = Array.isArray(item) ? item : [item];
        if (items.length > 1 || this.treeView === undefined) {
            return items;
        }

        const selectedItems = this.treeView.selection.filter(selected =>
            selected.contextValue === items[0].contextValue
        );
        return selectedItems.includes(items[0]) ? selectedItems : items;
    }

    async delete_library(item: element.Source_tree_element | element.Source_tree_element[]) {
        try {
            const prj = this.project_manager.get_selected_project();
            for (const selectedItem of this.getCommandSelection(item)) {
                if (selectedItem.contextValue !== 'library') {
                    continue;
                }
                const result = await prj.delete_file_by_logical_name(selectedItem.get_logical_name());
                if (!result.successful) {
                    vscode.window.showErrorMessage(result.msg);
                }
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Could not remove library: ${String(error)}`);
        }
    }

    async delete_source(item: element.Source_tree_element | element.Source_tree_element[]) {
        try {
            const prj = this.project_manager.get_selected_project();
            for (const selectedItem of this.getCommandSelection(item)) {
                if (selectedItem.contextValue !== 'source') {
                    continue;
                }
                const result = await prj.delete_file(selectedItem.get_name(), selectedItem.get_logical_name());
                if (!result.successful) {
                    vscode.window.showErrorMessage(result.msg);
                }
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Could not remove source: ${String(error)}`);
        }
    }

    async select_top(item?: element.Source_tree_element) {
        const prj = this.getSelectedProject();
        if (prj === undefined) {
            return;
        }
        try {
            // There is no item when the command is not executed from the tree
            const source = item?.get_name() ?? await pickToplevel(prj);
            if (source === undefined) {
                return;
            }
            if (prj.getProjectType() !== e_project_type.QUARTUS) {
                await prj.add_toplevel_path(source);
                return;
            }

            const project_examples_types = [
                'Set as top level design',
                'Set as top level testbench (only for simulation)'
            ];
            let picker_value = await vscode.window.showQuickPick(project_examples_types, {
                placeHolder: 'Choose the type of top level'
            });
            if (picker_value !== undefined) {
                if (picker_value === project_examples_types[0]) {
                    const result = await prj.add_toplevel_path(source);
                    this.showTopLevelMessage(result.successful, true);
                } else if (picker_value === project_examples_types[1]) {
                    const result = await prj.setTestbench(source);
                    this.showTopLevelMessage(result.successful, false);
                }
            }
        } catch (error) {}
    }

    private showTopLevelMessage(successful: boolean, onlyFailed: boolean) {
        if (successful === false && !onlyFailed === true) {
            vscode.window.showErrorMessage('The testbench can not be set as top level testbench.');
        } else {
            vscode.window.showInformationMessage('The testbench was set as top level testbench.');
        }
    }

    refresh_tree() {
        this.tree.refresh();
    }

    private async modifyFileProperties(element: element.Source_tree_element) {
        try {
            const prj = this.project_manager.get_selected_project();
            if (prj.getProjectType() === e_project_type.QUARTUS) {
                const OPTIONLIST = ['Set as testbench file (only for simulation)', 'Set as synthesis file'];
                const picker_value = await vscode.window.showQuickPick(OPTIONLIST, {
                    placeHolder: 'Set file type'
                });
                if (picker_value === undefined) {
                    return;
                }
                if (picker_value === OPTIONLIST[0]) {
                    await prj.modifyFileSourceType(
                        element.get_name(),
                        element.get_logical_name(),
                        e_source_type.SIMULATION
                    );
                } else if (picker_value === OPTIONLIST[1]) {
                    await prj.modifyFileSourceType(
                        element.get_name(),
                        element.get_logical_name(),
                        e_source_type.SYNTHESIS
                    );
                }
            } else {
                vscode.window.showInformationMessage('File properties are not available for Generic projects');
            }
        } catch (error) {}
    }
}
