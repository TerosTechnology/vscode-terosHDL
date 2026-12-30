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

import * as vscode from "vscode";
import * as element from "./element";
import * as path_lib from "path";
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';
import * as utils from "../utils";
import { Run_output_manager } from "../run_output";
import { t_message_level, showMessage, getConfig, getVSCodeWorkspaceStorage } from "../../utils/utils";
import * as yaml from "js-yaml";
import { BaseView } from "../baseView";
import { e_viewType } from "../common";
import { createProjectSandpiper, getUiTestExampleDestinationFolder } from "./utils";
import { e_event, ProjectEmitter } from "colibri/project_manager/projectEmitter";
import { copy_directory_recursive, read_file_sync } from "colibri/utils/file_utils";
import { getFamilyAndParts } from "colibri/project_manager/tool/quartus/utils";
import { GlobalConfigManager } from "colibri/config/config_manager";
import { QuartusProjectManager } from "colibri/project_manager/tool/quartus/quartusProjectManager";
import * as ProjectManager from "colibri/project_manager/project_manager";

enum e_project_add {
    EMPTY_GENERIC,
    LOAD_EXAMPLE,
    EMPTY_QUARTUS,
    LOAD_QUARTUS,
    LOAD_JSON,
    LOAD_YAML,
    LOAD_VUNIT,
    EMPTY_TLVERILOG,
}

const PROJECT_ADD_LIST: (vscode.QuickPickItem & { type: e_project_add })[] = [
    {
        type: e_project_add.EMPTY_GENERIC,
        label: "Create an empty Generic project",
        description: "Recommended",
        detail: "Start here if you have your own VHDL, Verilog or SystemVerilog files.",
    },
    {
        type: e_project_add.LOAD_EXAMPLE,
        label: "Load an example project",
        detail: "Copy a ready to use project and try TerosHDL with it.",
    },
    {
        type: e_project_add.EMPTY_QUARTUS,
        label: "Create an empty Intel® Quartus® Prime project",
        detail: "Needs Quartus installed. You choose the device family and part.",
    },
    {
        type: e_project_add.LOAD_QUARTUS,
        label: "Load an existing Intel® Quartus® Prime project",
        detail: "Open a .qsf file.",
    },
    {
        type: e_project_add.LOAD_JSON,
        label: "Load project from JSON EDAM",
        detail: "Open a project described in an EDAM JSON file, the format used by Edalize.",
    },
    {
        type: e_project_add.LOAD_YAML,
        label: "Load project from YAML EDAM",
        detail: "Open a project saved from TerosHDL or any other EDAM YAML file.",
    },
    {
        type: e_project_add.LOAD_VUNIT,
        label: "Load project from VUnit run.py",
        detail: "Create a project with the source files of a VUnit script.",
    },
    {
        type: e_project_add.EMPTY_TLVERILOG,
        label: "Create an empty TL-Verilog project",
        detail: "For Transaction-Level Verilog designs. It uses SandPiper.",
    },
];

export class Project_manager extends BaseView {
    private tree: element.ProjectProvider;
    private project_manager: Multi_project_manager;
    private emitterProject: ProjectEmitter;
    private run_output_manager: Run_output_manager;
    private context: vscode.ExtensionContext;

    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    // Constructor
    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    constructor(context: vscode.ExtensionContext, manager: Multi_project_manager,
        emitterProject: ProjectEmitter,
        run_output_manager: Run_output_manager) {

        super(e_viewType.PROJECT);

        this.set_commands();

        this.emitterProject = emitterProject;
        this.project_manager = manager;
        this.tree = new element.ProjectProvider(manager);
        this.run_output_manager = run_output_manager;

        this.context = context;

        const provider = new element.ProjectDecorator();
        context.subscriptions.push(vscode.window.registerFileDecorationProvider(provider));

        context.subscriptions.push(vscode.window.registerTreeDataProvider(element.ProjectProvider.getViewID(), 
            this.tree as unknown as element.BaseTreeDataProvider<element.Project>));
    }

    public getRefreshEvent(): e_event[] {
        return [];
    }

    open_doc() {
        vscode.env.openExternal(vscode.Uri.parse('https://terostechnology.github.io/terosHDLdoc/'));
    }

    set_commands() {
        vscode.commands.registerCommand("teroshdl.documentation", () => this.open_doc());

        vscode.commands.registerCommand("teroshdl.view.project.add", (item) => this.add_project(item));
        vscode.commands.registerCommand("teroshdl.view.project.select", (item) => this.select_project(item));
        vscode.commands.registerCommand("teroshdl.view.project.delete", (item) => this.delete_project(item));
        vscode.commands.registerCommand("teroshdl.view.project.rename", (item) => this.rename_project(item));
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    // Project
    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    async add_project(item: element.Project) {
        const picker_value = (await vscode.window.showQuickPick(PROJECT_ADD_LIST, {
            placeHolder: "Add/load a project.",
            matchOnDetail: true,
        }))?.type;

        // Empty project
        if (picker_value === e_project_add.EMPTY_GENERIC) {
            // Create project
            const project_name = await utils.get_project_name("Set the project name", this.project_manager);
            if (project_name !== undefined) {
                try {
                    const prj = new ProjectManager.Project_manager(project_name, '', this.emitterProject,
                        getVSCodeWorkspaceStorage(this.context));
                    this.addAndSelectProject(prj);
                    this.suggestAddSources(prj);
                } catch (error) {
                    this.showProjectError("The project can't be created", error);
                }
            }
        }
        // Create new Quartus project
        else if (picker_value === e_project_add.EMPTY_QUARTUS) {
            // Working directory
            const working_directory = await
                utils.get_from_open_dialog("What is the working directory for this project?", true, false, false,
                    "Choose", {});
            if (working_directory.length !== 1) {
                return;
            }

            // Project name
            const project_name = await utils.get_project_name("What is the name of this project?", this.project_manager);
            if (project_name === undefined) {
                return;
            }
            try {
                // Device family
                const family_list = await 
                    getFamilyAndParts(GlobalConfigManager.getInstance().get_config(),
                        this.emitterProject);
                const family_list_string = family_list.map(x => x.family);
                let picker_family = await vscode.window.showQuickPick(family_list_string, {
                    placeHolder: "Device family",
                });
                if (picker_family === undefined) {
                    return;
                }
                // Device part
                const part_list = family_list.filter(x => x.family === picker_family)[0].part_list;

                const picker_part = await vscode.window.showQuickPick(part_list, {
                    placeHolder: "Device",
                });
                if (picker_part === undefined) {
                    return;
                }

                // Create project
                const quartusProject =
                    await QuartusProjectManager.fromNewQuartusProject(
                        GlobalConfigManager.getInstance().get_config(),
                        project_name, picker_family, picker_part,
                        working_directory[0], this.emitterProject);

                // Add project to manager
                this.addAndSelectProject(quartusProject);
                this.suggestAddSources(quartusProject);
            } catch (error) {
                const msg = "Intel@ Quartus@ Prime project can't be created. Check the TerosHDL: Debug output.";
                showMessage(msg, t_message_level.WARNING);
            }
        }
        // Load from Quartus
        else if (picker_value === e_project_add.LOAD_QUARTUS) {
            const path_list = await utils.get_from_open_dialog("Load Quartus project", false, true, false,
                "Select Quartus project", { 'Quartus project (*.qsf)': ['qsf'] });
            for (const path of path_list) {
                await this.create_project_from_quartus(path);
            }
        }
        // Load from JSON EDAM
        else if (picker_value === e_project_add.LOAD_JSON) {
            const path_list = await utils.get_from_open_dialog("Load project", false, true, true,
                "Select JSON EDAM files", { 'JSON files (*.json, *.JSON)': ['json', 'JSON'] });
            for (const path of path_list) {
                await this.create_project_from_json(path);
            };
        }
        // Load from YAML EDAM
        else if (picker_value === e_project_add.LOAD_YAML) {
            const path_list = await utils.get_from_open_dialog("Load project", false, true, true,
                "Select YAML EDAM files", { 'YAML files (*.yaml, *.yml)': ['yaml', 'yml'] });
            for (const path of path_list) {
                await this.create_project_from_yaml(path);
            };
        }
        // Load from VUnit
        else if (picker_value === e_project_add.LOAD_VUNIT) {
            // Create project
            const project_name = await utils.get_project_name("Set the project name", this.project_manager);
            if (project_name !== undefined) {
                try {
                    const prj = new ProjectManager.Project_manager(
                        project_name, '', this.emitterProject, getVSCodeWorkspaceStorage(this.context)
                    );
                    this.addAndSelectProject(prj);
                    await utils.add_sources_from_vunit(prj, true);
                } catch (error) {
                    this.showProjectError("The project can't be created", error);
                }
            }
        }
        // Load an example
        else if (picker_value === e_project_add.LOAD_EXAMPLE) {
            const project_examples_types = ['Documenter examples', 'State machine examples',
                'Xsim', 'GHDL', 'Icarus', 'IceStorm', 'ModelSim',
                'Vivado', 'Yosys', 'VUnit', 'cocotb', 'raptor_counter', 'raptor_counter_vhdl',
                'raptor_aes_decrypt_fpga', 'raptor_and2_gemini', 'Tang Nano 9K'];
            let picker_value = await vscode.window.showQuickPick(project_examples_types, {
                placeHolder: "Choose an example project.",
            });
            if (picker_value !== undefined) {
                if (picker_value === 'Documenter examples') {
                    picker_value = 'documenter';
                }
                if (picker_value === 'State machine examples') {
                    picker_value = 'state_machine';
                }
                if (picker_value === 'Tang Nano 9K') {
                    picker_value = 'tang_nano_9k';
                }

                const exampleFolder = path_lib.join(this.context.extensionUri.fsPath, "resources",
                    "project_manager", "examples", picker_value.toLowerCase());
                
                let destinationFolder: string | undefined;
                if (process.env.TEROSHDL_UI_TEST_EXAMPLE_DESTINATION === "1") {
                    destinationFolder = getUiTestExampleDestinationFolder(this.context, picker_value);
                }
                else {
                    const destinationFolders = await utils.get_from_open_dialog(
                        "Select destination folder for the example",
                        true,
                        false,
                        false,
                        "Select destination folder",
                        {}
                    );
                    if (destinationFolders.length === 1) {
                        destinationFolder = destinationFolders[0];
                    }
                }

                if (destinationFolder !== undefined) {
                    
                    // Copy all files and folders from the example to the destination folder
                    await vscode.window.withProgress({
                        location: vscode.ProgressLocation.Notification,
                        title: "Copying example files...",
                        cancellable: false
                    }, (_progress, _token) => {
                        return new Promise<void>((resolve) => {
                            try {
                                copy_directory_recursive(exampleFolder, destinationFolder);
                                resolve();
                            } catch (error) {
                                showMessage(`Error copying example files: ${error}`, t_message_level.ERROR);
                                resolve();
                            }
                        });
                    });

                    // Load the project from the destination folder
                    const project_path = path_lib.join(destinationFolder, 'project.yml');
                    if (await this.create_project_from_yaml(project_path)) {
                        showMessage(
                            `Example project copied and loaded successfully.`, 
                            t_message_level.INFO
                        );
                    }
                }
            }
        }
        // new sandpiper project
        else if (picker_value === e_project_add.EMPTY_TLVERILOG) {
            try {
                const prj = await createProjectSandpiper(this.project_manager, this.emitterProject);
                if (prj !== undefined) {
                    this.addAndSelectProject(prj);
                    this.suggestAddSources(prj);
                }
            } catch (error) {
                this.showProjectError("The project can't be created", error);
            }
        }
    }

    /**
     * Add a project and select it, so the user can work with it without selecting it by hand.
    **/
    private addAndSelectProject(prj: ProjectManager.Project_manager) {
        this.project_manager.add_project(prj);
        this.project_manager.set_selected_project(prj);
        this.run_output_manager.clear();
    }

    private async suggestAddSources(prj: ProjectManager.Project_manager) {
        const ADD_SOURCES = "Add sources";
        const answer = await vscode.window.showInformationMessage(
            `Project ${prj.get_name()} created. The next step is to add your source files.`, ADD_SOURCES);
        // The user can select or delete projects while the message is open
        if (answer === ADD_SOURCES && this.project_manager.get_projects().includes(prj)) {
            this.project_manager.set_selected_project(prj);
            await vscode.commands.executeCommand("teroshdl.view.source.add");
        }
    }

    async create_project_from_quartus(prj_path: string) {
        vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Loading Intel@ Quartus@ Project@...",
            cancellable: false
        }, (_progress, _token) => {
            return new Promise<void>(async (resolve) => {
                try {
                    // Create project
                    const quartusProject =
                        await QuartusProjectManager.fromExistingQuartusProject(
                            GlobalConfigManager.getInstance().get_config(),
                            prj_path, this.emitterProject
                        );
                    // Add project to manager
                    this.addAndSelectProject(quartusProject);
                    const msg = `Intel@ Quartus@ Prime project ${quartusProject.get_name()} loaded.`;
                    showMessage(msg, t_message_level.INFO);
                    resolve();
                } catch (error) {
                    const msg = "Intel@ Quartus@ Prime project can't be loaded. Check the TerosHDL: Debug Output.";
                    showMessage(msg, t_message_level.WARNING);
                    resolve();
                }
            });
        });
    }

    private showProjectError(message: string, error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        showMessage(`${message}: ${reason}`, t_message_level.ERROR);
    }

    async create_project_from_json(prj_path: string) {
        try {
            const prj = await ProjectManager.Project_manager.fromJson(
                JSON.parse(read_file_sync(prj_path)), prj_path, this.emitterProject,
                getVSCodeWorkspaceStorage(this.context));
            this.addAndSelectProject(prj);
        } catch (error) {
            this.showProjectError(`The project ${prj_path} can't be loaded`, error);
        }
    }

    async create_project_from_yaml(prj_path: string): Promise<boolean> {
        try {
            const fileContent = read_file_sync(prj_path);
            const repJSON = yaml.load(fileContent, { json: true });
            const prj = await ProjectManager.Project_manager.fromJson(
                repJSON, prj_path, this.emitterProject, getVSCodeWorkspaceStorage(this.context));
            this.addAndSelectProject(prj);
            return true;
        } catch (error) {
            this.showProjectError(`The project ${prj_path} can't be loaded`, error);
            return false;
        }
    }

    select_project(item: element.Project) {
        try {
            const projectName = item.get_project_name();
            const project = this.project_manager.get_project_by_name(projectName);
            this.project_manager.set_selected_project(project);
            this.run_output_manager.clear();
        } catch (error) {
            // Handle error silently
        }
    }

    delete_project(item: element.Project) {
        try {
            this.project_manager.delete_project(this.project_manager.get_project_by_name(item.get_project_name()));
        } catch (error) {
        }
    }

    async rename_project(item: element.Project) {
        const new_project_name = await utils.get_project_name("New project name", this.project_manager);
        if (new_project_name !== undefined) {
            try {
                const projectName = item.get_project_name();
                const project = this.project_manager.get_project_by_name(projectName);
                this.project_manager.rename_project(project, new_project_name);
            } catch (error) {
                // Handle error silently
            }
        }
    }

    refresh_tree() {
        this.tree.refresh();
    }

    get_doc_msg(msg_url: string) {
        const doc_msg = `Check the documentation to install it: ${msg_url}`;
        return doc_msg;
    }
}