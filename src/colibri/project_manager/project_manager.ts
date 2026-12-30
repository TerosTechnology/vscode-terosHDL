/* eslint-disable max-len */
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

import {
    t_file, t_action_result, t_watcher,
    e_watcher_type,
    e_file_origin,
    e_project_type,
    t_timing_path,
    e_source_type,
    e_timing_mode,
    t_terminalCommandDefinition
} from "./common";
import * as  manager_watcher from "./list_manager/watcher";
import * as  manager_file from "./list_manager/file";
import * as  manager_hook from "./list_manager/hook";
import * as  manager_parameter from "./list_manager/parameter";
import * as  manager_toplevel_path from "./list_manager/toplevel_path";
import * as  manager_dependency from "./dependency/dependency";
import { Tool_manager } from "./tool/tools_manager";
import {
    t_test_declaration, t_test_result, e_clean_step, e_taskType, t_test_artifact,
    e_reportType,
    e_taskState,
    t_ipCatalogRep,
} from "./tool/common";
import { t_project_definition } from "./project_definition";
import * as file_utils from "../utils/file_utils";
import * as hdl_utils from "../utils/hdl_utils";
import { ConfigManager, GlobalConfigManager } from "../config/config_manager";
import {
    e_config, e_formatter_standalone_name_case, e_tools_general_select_tool, get_config_from_json, get_default_config
} from "../config/config_declaration";
import * as utils from "./utils/utils";
import * as python from "../process/python";
import { l_error } from "../linter/common";
import { Linter } from "../linter/linter";
import { t_linter_name, l_options } from "../linter/common";
import { get_files_from_csv } from "./prj_loaders/csv_loader";
import { get_files_from_vivado } from "./prj_loaders/vivado_loader";
import { get_files_from_vunit } from "./prj_loaders/vunit_loader";
import { t_taskRep } from "./tool/common";
import { ChildProcess } from "child_process";
import { p_result } from "../process/common";
import { TaskStateManager } from "./tool/taskState";
import { ProjectEmitter, e_event } from "./projectEmitter";
import { LANGUAGE } from "../common/general";
import { basename, dirname, resolve } from "path";
import { get } from "lodash";
import { isDeepStrictEqual } from "util";
import { getTaskList } from "./tool/utils";
import { runTaskGHDL } from "./tool/ghdl/taskRunners";
import { runTaskYosys } from "./tool/yosys/taskRunners";
import { runTasknvc } from "./tool/nvc/taskRunners";
import { runTaskNextpnr } from "./tool/nextpnr/taskRunners";
import { Logger, LoggerBase } from "colibri/logger/logger";

export const DEFAULT_LIBRARY = "teroshdlDefault";

/** vhdl_ls rejects `work` as a library name, so unnamed and `work` files share the default library. */
function toml_library_name(logical_name: string | undefined): string {
    if (logical_name === undefined || logical_name === '' || logical_name.toLowerCase() === 'work') {
        return DEFAULT_LIBRARY;
    }
    return logical_name;
}

const VUNIT_LIBRARY = "vunit_lib";

/** vhdl_ls has its own std and ieee libraries. If the configuration defines them, the standard packages are lost. */
function is_vhdl_ls_library(name: string): boolean {
    return ["std", "ieee"].includes(name.toLowerCase());
}

/** VHDL library as it is written in the vhdl_ls configuration. */
type t_toml_library = {
    name: string,
    files: string[],
    /** The library can be used, but vhdl_ls does not report the problems of its files. */
    is_third_party: boolean
};

/** Library that is not in the project, it is defined in the settings. */
export type t_external_library = {
    name: string,
    path: string
};

/**
 * Adds files to a library, and creates it if needed. vhdl_ls rejects the whole configuration if a library is
 * defined twice, and the library names are not case sensitive in VHDL.
 */
function add_to_toml_library(libraries: t_toml_library[], name: string, file: string): t_toml_library {
    let library = libraries.find((element) => element.name.toLowerCase() === name.toLowerCase());
    if (library === undefined) {
        library = { name: name, files: [], is_third_party: false };
        libraries.push(library);
    }
    if (!library.files.includes(file)) {
        library.files.push(file);
    }
    return library;
}

function toml_string(value: string): string {
    // The literal strings have no escape sequences, so they are the best ones for the Windows paths
    return value.includes("'") ? JSON.stringify(value) : `'${value}'`;
}

function toml_key(value: string): string {
    return /^[\w-]+$/.test(value) ? value : toml_string(value);
}

function get_toml_from_libraries(libraries: t_toml_library[]): string {
    let toml = "[libraries]\n\n";
    for (const library of libraries) {
        const files_in_library = library.files.map((file) => `  ${toml_string(file)},\n`).join("");
        toml += `${toml_key(library.name)}.files = [\n${files_in_library}]\n`;
        if (library.is_third_party) {
            toml += `${toml_key(library.name)}.is_third_party = true\n`;
        }
        toml += "\n";
    }
    if (libraries.length === 0) {
        toml += `${DEFAULT_LIBRARY}.files = []\n\n`;
    }
    return toml;
}

export class Project_manager extends ConfigManager {
    /**  Name of the project */
    private name: string;
    private reference_path = "";
    /** Path of the project */
    public _projectDiskPath = "";
    /** Contains all the HDL source files, constraint files, vendor IP description files, 
     * memory initialization files etc. for the project. */
    private files = new manager_file.File_manager();
    private source_update: Promise<void> = Promise.resolve();
    /** File watcher. */
    private watchers: manager_watcher.Watcher_manager;
    /** A dictionary of extra commands to execute at various stages of the project build/run. */
    private hooks = new manager_hook.Hook_manager();
    /** Specifies build- and run-time parameters, such as plusargs, VHDL generics, Verilog defines etc. */
    private parameters = new manager_parameter.Parameter_manager();
    /** Toplevel path(s) for the project. */
    private toplevel_path = new manager_toplevel_path.Toplevel_path_manager();
    private tools_manager = new Tool_manager(undefined);
    protected emitterProject: ProjectEmitter;
    /** Linter */
    private linter = new Linter();
    private _taskStateManager: TaskStateManager = new TaskStateManager([]);

    constructor(name: string, projectDiskPath: string, emitterProject: ProjectEmitter,
        buildBasePath: string | undefined) {

        super(get_undefined_config());
        this.name = name;

        if (projectDiskPath) {
            this._projectDiskPath = projectDiskPath;
        }
        else if (buildBasePath) {
            this._projectDiskPath = utils.createRandomFolderFromBasePath(name, buildBasePath);
        }

        this.emitterProject = emitterProject;
        this.watchers = new manager_watcher.Watcher_manager(() => this.with_source_update(async () => {
            const importedFiles: { file: t_file; watcher_path: string }[] = [];
            for (const watcher of this.watchers.get().map(item => ({ ...item }))) {
                this.emitterProject.emitEvent(this.name, e_event.WATCHER_LOADING);
                try {
                    if (!file_utils.check_if_path_exist(watcher.path)) {
                        throw new Error(`Watcher file does not exist: ${watcher.path}`);
                    }

                    let result;
                    if (watcher.watcher_type === e_watcher_type.CSV) {
                        result = get_files_from_csv(watcher.path, false);
                    }
                    else if (watcher.watcher_type === e_watcher_type.VUNIT) {
                        result = await get_files_from_vunit(this.get_config(), watcher.path, false);
                    }
                    else if (watcher.watcher_type === e_watcher_type.VIVADO) {
                        result = await get_files_from_vivado(this.get_config(), watcher.path, false);
                    }
                    else {
                        throw new Error(`Unsupported watcher type: ${watcher.watcher_type}`);
                    }
                    if (!result.successful) {
                        throw new Error(`Could not load watcher ${watcher.path}: ${result.msg}`);
                    }
                    importedFiles.push(...result.file_list.map(file => ({ file, watcher_path: watcher.path })));
                } catch (error) {
                    this.warn_restore(`Could not refresh watcher ${watcher.path}: ${String(error)}`);
                }
                finally {
                    this.emitterProject.emitEvent(this.name, e_event.WATCHER_FINISHED);
                }
            }

            const result = this.files.replace_watcher_contributions(importedFiles);
            if (!result.successful) {
                throw new Error(result.msg);
            }
            this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
        }), emitterProject);
    }

    protected with_source_update<T>(operation: () => Promise<T>): Promise<T> {
        const update = this.source_update.then(operation);
        this.source_update = update.then(() => undefined, () => undefined);
        return update;
    }

    set taskStateManager(taskStateManager: TaskStateManager) {
        this._taskStateManager = taskStateManager;
    }

    get taskStateManager(): TaskStateManager {
        return this._taskStateManager;
    }

    set projectDiskPath(projectDiskPath: string) {
        this._projectDiskPath = projectDiskPath;
    }

    get projectDiskPath(): string {
        return this._projectDiskPath;
    }

    /**
     * Get project type
     * @returns Project type
     */
    public getProjectType(): e_project_type {
        return e_project_type.GENERIC;
    }

    public get_name() {
        return this.name;
    }

    public rename(name: string) {
        this.name = name;
        this.emitterProject.emitEvent(this.name, e_event.RENAME_PROJECT);
    }

    get_watcher_type(path: string): e_watcher_type {
        let watcher_type = e_watcher_type.CSV;
        this.watchers.get().forEach(watcher => {
            if (watcher.path === path) {
                watcher_type = watcher.watcher_type;
            }
        });
        return watcher_type;
    }

    protected async notifyChanged(): Promise<void> {
        this.emitterProject.emitEvent(this.name, e_event.GLOBAL_REFRESH);
    }

    protected async notifyProjectChanged(): Promise<void> {
        this.emitterProject.emitEvent(this.name, e_event.PROJECT_CHANGED);
    }

    // eslint-disable-next-line @typescript-eslint/no-empty-function
    public async syncWithDisk(): Promise<void> {
    }

    ////////////////////////////////////////////////////////////////////////////
    // Utils
    ////////////////////////////////////////////////////////////////////////////
    public getRunTitle(): string {
        const currentTool = this.get_config().tools.general.select_tool;
        const notTestbencheTool = [
            e_tools_general_select_tool.icestorm,
            e_tools_general_select_tool.ise,
            e_tools_general_select_tool.openfpga,
            e_tools_general_select_tool.quartus,
            e_tools_general_select_tool.sandpiper,
            e_tools_general_select_tool.vivado,
            e_tools_general_select_tool.raptor,
        ];

        if (notTestbencheTool.includes(currentTool)) {
            return "DESIGN UNITS";
        }
        return "TESTBENCHES";
    }

    ////////////////////////////////////////////////////////////////////////////
    // Project
    ////////////////////////////////////////////////////////////////////////////
    static async fromJson(jsonContent: any, reference_path: string, emitterProject: ProjectEmitter,
        buildBasePath: string): Promise<Project_manager> {

        const buildPath = jsonContent.project_disk_path ?
            jsonContent.project_disk_path : utils.createRandomFolderFromBasePath(jsonContent.name, buildBasePath);

        const prj = new Project_manager(jsonContent.name, buildPath, emitterProject, buildBasePath);
        prj.reference_path = reference_path;
        await prj.restore_project_files(jsonContent, reference_path);

        // The top level is saved as an empty string if the project doesn't have one
        if (jsonContent.toplevel) {
            const toplevel_path = file_utils.get_absolute_path(file_utils.get_directory(reference_path),
                jsonContent.toplevel);
            if (file_utils.check_if_path_exist(toplevel_path)) {
                prj.add_toplevel_path(toplevel_path);
            }
        }

        if (jsonContent?.["configuration"]) {
            // The file can have only some of the options. The rest come from the global config:
            // with the default ones the project would override what the user has configured.
            const configuration = merge_configs(
                jsonContent["configuration"], GlobalConfigManager.getInstance().get_config()
            );
            await prj.set_config(get_config_from_json(configuration));
        }
        await prj.restore_project_watchers(jsonContent, reference_path);
        return prj;
    }

    private warn_restore(message: string): void {
        if (!this.emitterProject.emitEventLog(message, e_event.STDOUT_ERROR)) {
            Logger.logger.warn(message);
        }
    }

    protected async restore_project_files(jsonContent: any, reference_path: string): Promise<void> {
        const teroshdl_state = jsonContent?.["teroshdl_state"] ?? {};

        if (teroshdl_state?.library_overrides) {
            this.files.set_library_overrides(teroshdl_state.library_overrides);
        }

        const saved_origins: unknown = teroshdl_state.file_origins;
        const legacy_file_origins = saved_origins === undefined;
        const origins_by_file = new Map<string, { origins: e_file_origin[]; watcher_paths: string[] }>();
        const is_valid_origin_entry = (entry: unknown): entry is {
            name: string;
            logical_name: string;
            origins: e_file_origin[];
            watcher_paths: string[];
        } => {
            if (typeof entry !== "object" || entry === null) {
                return false;
            }
            const candidate = entry as Record<string, unknown>;
            return typeof candidate.name === "string" && candidate.name !== "" &&
                typeof candidate.logical_name === "string" &&
                Array.isArray(candidate.origins) &&
                candidate.origins.every((origin: unknown) =>
                    Object.values(e_file_origin).some(value => value === origin)) &&
                Array.isArray(candidate.watcher_paths) &&
                candidate.watcher_paths.every((watcher_path: unknown) =>
                    typeof watcher_path === "string" && watcher_path !== "");
        };
        if (saved_origins !== undefined) {
            if (!Array.isArray(saved_origins) || !saved_origins.every(is_valid_origin_entry)) {
                this.warn_restore(`Ignoring invalid saved file origins in project ${this.name}`);
            } else {
                for (const entry of saved_origins) {
                    const name = resolve(dirname(reference_path), entry.name);
                    const key = JSON.stringify([name, entry.logical_name]);
                    if (origins_by_file.has(key)) {
                        this.warn_restore(`Ignoring duplicate saved file origins for ${name}`);
                        continue;
                    }
                    origins_by_file.set(key, {
                        origins: entry.origins,
                        watcher_paths: entry.watcher_paths.map(watcher_path =>
                            resolve(dirname(reference_path), watcher_path))
                    });
                }
            }
        }

        // Files
        const saved_files: unknown = jsonContent?.files;
        if (!Array.isArray(saved_files)) {
            this.warn_restore(`Ignoring invalid saved files in project ${this.name}`);
            return;
        }
        const restored_files = new Set<string>();
        for (const file of saved_files) {
            if (typeof file !== "object" || file === null ||
                typeof file.name !== "string" ||
                (file.logical_name !== undefined && typeof file.logical_name !== "string")) {
                this.warn_restore(`Ignoring invalid saved file in project ${this.name}`);
                continue;
            }
            const name = file.name === "" ? "" :
                file_utils.get_absolute_path(file_utils.get_directory(reference_path), file.name);

            const is_include_file = file?.["is_include_file"] ?? false;
            const include_path = file?.["include_path"] ?? "";
            const logical_name = file?.["logical_name"] ?? "";
            const file_key = JSON.stringify([name, logical_name]);
            if (restored_files.has(file_key)) {
                this.warn_restore(`Could not restore file ${name}: The file is duplicated`);
                continue;
            }
            restored_files.add(file_key);
            const is_manual = file?.["is_manual"] ?? true;
            const file_type = file_utils.get_language_from_filepath(name);
            const file_version = file_utils.check_default_version_for_filepath(name, file.file_version);
            const source_type = file?.["source_type"] ?? e_source_type.NONE;

            const source: t_file = {
                name: name, is_include_file: is_include_file,
                include_path: include_path, logical_name: logical_name,
                is_manual: is_manual, file_type: file_type,
                file_version: file_version,
                source_type: source_type,
            };
            const key = JSON.stringify([resolve(dirname(reference_path), file.name), logical_name]);
            const provenance = origins_by_file.get(key);
            if (provenance !== undefined) {
                const result = this.files.add_contribution({ ...source, ...provenance });
                if (!result.successful) {
                    this.warn_restore(`Ignoring invalid saved file origins for ${name}: ${result.msg}`);
                    const fallback = this.add_source(source);
                    if (!fallback.successful) {
                        this.warn_restore(`Could not restore file ${name}: ${fallback.msg}`);
                        continue;
                    }
                }
                origins_by_file.delete(key);
                this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
            } else {
                const result = legacy_file_origins && !source.is_manual
                    ? this.files.add_contribution({
                        ...source,
                        origins: [e_file_origin.UNKNOWN],
                        watcher_paths: []
                    })
                    : this.add_source(source);
                if (!result.successful) {
                    this.warn_restore(`Could not restore file ${name}: ${result.msg}`);
                    continue;
                }
                this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
            }
        }
        for (const [key] of origins_by_file) {
            const [_name, logical_name] = JSON.parse(key) as [string, string];
            this.warn_restore(`Ignoring saved file origins that refer to a missing file: ${_name} (${logical_name})`);
        }
    }

    protected async restore_project_watchers(jsonContent: any, reference_path: string): Promise<void> {
        const teroshdl_state = jsonContent?.["teroshdl_state"] ?? {};
        const watcher_list: unknown = jsonContent?.["watchers"] ?? [];
        if (!Array.isArray(watcher_list)) {
            this.warn_restore(`Ignoring invalid saved watchers in project ${this.name}`);
        } else {
            const restored_paths = new Set<string>();
            for (const watcher of watcher_list) {
                if (typeof watcher !== "object" || watcher === null ||
                    typeof watcher.path !== "string" || watcher.path === "" ||
                    !Object.values(e_watcher_type).some(type => type === watcher.watcher_type)) {
                    this.warn_restore(`Ignoring invalid saved watcher in project ${this.name}`);
                    continue;
                }
                const path = resolve(dirname(reference_path), watcher.path);
                if (restored_paths.has(path)) {
                    this.warn_restore(`Ignoring duplicate saved watcher ${watcher.path}`);
                    continue;
                }
                restored_paths.add(path);
                const result = this.add_file_to_watcher({ ...watcher, path }, false);
                if (!result.successful) {
                    this.warn_restore(`Could not restore watcher ${watcher.path}: ${result.msg}`);
                }
            }
        }

        if (this.watchers.get().length > 0 ||
            this.files.get().some(file => (file.watcher_paths?.length ?? 0) > 0)) {
            try {
                await this.refresh_watchers();
            } catch (error) {
                const message = `Error updating watchers: ${String(error)}`;
                if (!this.emitterProject.emitEventLog(message, e_event.STDOUT_ERROR)) {
                    Logger.logger.error(message);
                }
            }
        }
        this.files.prune_library_overrides();

        if (Array.isArray(teroshdl_state.visual_order)) {
            const absoluteVisualOrder = teroshdl_state.visual_order.map((key: unknown) => {
                if (typeof key !== "string") {
                    return "";
                }
                try {
                    const [name, logical_name] = JSON.parse(key) as [unknown, unknown];
                    if (typeof name !== "string" || typeof logical_name !== "string") {
                        return "";
                    }
                    const absolute_name = name === ""
                        ? ""
                        : resolve(dirname(reference_path), name);
                    return JSON.stringify([absolute_name, logical_name]);
                } catch {
                    return "";
                }
            }).filter((key: string) => key !== "");
            this.files.apply_visual_order(absoluteVisualOrder);
            this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
        }
    }

    ////////////////////////////////////////////////////////////////////////////
    // Linter
    ////////////////////////////////////////////////////////////////////////////
    public async lint_from_file(file_path: string, linter_name: t_linter_name,
        options: l_options): Promise<l_error[]> {

        if (this.check_if_path_in_project(file_path) === false) {
            return await this.linter.lint_from_file(linter_name, file_path, options);
        }
        return await this.linter.lint_from_project(file_path, this.files.get(), linter_name, options);
    }

    ////////////////////////////////////////////////////////////////////////////
    // Toplevel
    ////////////////////////////////////////////////////////////////////////////
    /**
     * Add top level path to project from entity. Delete de previous one.
     * @param toplevel_path_inst Top level entity to add.
     * @returns Operation result
    **/
    public async add_toplevel_path_from_entity(entity_name: string): Promise<t_action_result> {
        const file_list = this.files.get();
        for (const file of file_list) {
            const entity_name_of_file = hdl_utils.get_toplevel_from_path(file.name);
            if (entity_name_of_file === entity_name) {
                this.toplevel_path.clear();
                const result = this.add_toplevel_path(file.name);
                this.emitterProject.emitEvent(this.name, e_event.SELECT_TOPLEVEL);
                return result;
            }
        }
        this.emitterProject.emitEvent(this.name, e_event.SELECT_TOPLEVEL);
        return {
            result: undefined,
            successful: false,
            msg: "Entity not found."
        };
    }

    /**
     * Add testbench path to project. Delete de previous one.
     * @param toplevel_path_inst Top level path to add.
     * @returns Operation result
    **/
    public async setTestbench(filePath: string): Promise<t_action_result> {
        this.toplevel_path.clear();
        const result = this.toplevel_path.add(filePath);
        this.emitterProject.emitEvent(this.name, e_event.SELECT_TOPLEVEL_TESTBENCH);
        return result;
    }

    /**
     * Add top level path to project. Delete de previous one.
     * @param toplevel_path_inst Top level path to add.
     * @returns Operation result
    **/
    public async add_toplevel_path(toplevel_path_inst: string, emitEvent = true): Promise<t_action_result> {
        // Save old top level path
        const oldTopLevelList = this.toplevel_path.get();
        let oldTopLevel = "";
        if (oldTopLevelList.length > 0) {
            oldTopLevel = oldTopLevelList[0];
        }

        this.toplevel_path.clear();
        const result = this.toplevel_path.add(toplevel_path_inst);
        if (oldTopLevel !== toplevel_path_inst && emitEvent) {
            this.emitterProject.emitEvent(this.name, e_event.SELECT_TOPLEVEL);
        }
        return result;
    }

    /**
     * Delete top level path to project.
     * @param toplevel_path_inst Top level path to delete.
     * @returns Operation result
    **/
    delete_toplevel_path(toplevel_path_inst: string): t_action_result {
        const result = this.toplevel_path.delete(toplevel_path_inst);
        this.emitterProject.emitEvent(this.name, e_event.SELECT_TOPLEVEL);
        return result;
    }

    /**
     * Get top level path.
     * @returns Top level path.
    **/
    get_toplevel_path(): string[] {
        return this.toplevel_path.get();
    }

    ////////////////////////////////////////////////////////////////////////////
    // Watcher
    ////////////////////////////////////////////////////////////////////////////
    add_file_to_watcher(watcher: t_watcher, update = true): t_action_result {
        if (watcher.path === "") {
            return { result: "", successful: false, msg: "Watcher path cannot be empty" };
        }
        const normalized = { ...watcher, path: resolve(watcher.path) };
        const result = update ? this.watchers.add(normalized) : this.watchers.add_without_update(normalized);
        this.emitterProject.emitEvent(this.name, e_event.ADD_WATCHER);
        return result;
    }

    delete_file_in_watcher(watcher_path: string): t_action_result {
        if (watcher_path === "") {
            return { result: "", successful: false, msg: "Watcher path cannot be empty" };
        }
        const result = this.watchers.delete(resolve(watcher_path));
        this.emitterProject.emitEvent(this.name, e_event.REMOVE_WATCHER);
        return result;
    }

    public async refresh_watchers(): Promise<void> {
        await this.watchers.refresh();
    }

    ////////////////////////////////////////////////////////////////////////////
    // File
    ////////////////////////////////////////////////////////////////////////////
    public async modifyFileSourceType(filePath: string, logicalName: string,
        newSourceType: e_source_type): Promise<boolean> {
        for (const file of this.files.get()) {
            if (file.name === filePath && file.logical_name === logicalName) {
                if (file.source_type !== newSourceType) {
                    file.source_type = newSourceType;
                    this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
                    return true;
                }
                break;
            }
        }
        return false;
    }

    async add_file_from_vivado(vivado_path: string, is_manual: boolean)
        : Promise<t_action_result> {

        const result = await get_files_from_vivado(this.get_config(), vivado_path, is_manual);
        this.add_file_from_array(result.file_list);
        const action_result: t_action_result = {
            result: result.file_list,
            successful: result.successful,
            msg: result.msg
        };
        return action_result;
    }

    async add_file_from_vunit(vunit_path: string, is_manual: boolean
    ): Promise<t_action_result> {

        const result = await get_files_from_vunit(this.get_config(), vunit_path, is_manual);
        if (result.successful === false) {
            this.emitterProject.emitEventLog(result.msg, e_event.STDOUT_ERROR);
        }

        this.add_file_from_array(result.file_list);

        // The VUnit tool runs the tests with this run.py, also when the toplevel is a VHDL testbench.
        // The files are already loaded, so the watcher does not need to load them now.
        if (result.successful) {
            this.add_file_to_watcher({ path: vunit_path, watcher_type: e_watcher_type.VUNIT }, false);
        }

        const action_result: t_action_result = {
            result: result.file_list,
            successful: result.successful,
            msg: result.msg
        };
        return action_result;
    }

    add_file_from_csv(csv_path: string, is_manual: boolean): t_action_result {
        const result = get_files_from_csv(csv_path, is_manual);
        this.add_file_from_array(result.file_list);
        const action_result: t_action_result = {
            result: result.file_list,
            successful: result.successful,
            msg: result.msg
        };
        return action_result;
    }

    private add_source(file: t_file): t_action_result {
        const existing = this.files.get().find(item =>
            item.name === file.name && item.logical_name === file.logical_name
        );
        return file.is_manual && existing !== undefined && !existing.is_manual
            ? this.files.add_contribution(file)
            : this.files.add(file);
    }

    public async add_file(file: t_file): Promise<t_action_result> {
        const result = this.add_source(file);
        this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
        return result;
    }

    public async move_and_reorder_files(
        files: { name: string; logical_name: string }[],
        to_library: string,
        new_index: number
    ): Promise<t_action_result> {
        const result = this.files.move_and_reorder_files(files, to_library, new_index);

        if (result.successful) {
            this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
        }
        return result;
    }

    public async add_file_from_array(file_list: t_file[], emitEvent = true): Promise<t_action_result> {
        const errors: string[] = [];
        file_list.forEach(file => {
            const merging_manual = file.is_manual && this.files.get().some(item =>
                item.name === file.name && item.logical_name === file.logical_name && !item.is_manual
            );
            const result = this.add_source(file);
            if (!result.successful && merging_manual) {
                errors.push(`${file.name}: ${result.msg}`);
            }
        });
        if (errors.length > 0) {
            const message = errors.join("; ");
            if (!this.emitterProject.emitEventLog(message, e_event.STDOUT_ERROR)) {
                Logger.logger.error(message);
            }
        }
        if (emitEvent) {
            this.emitterProject.emitEvent(this.name, e_event.ADD_SOURCE);
        }
        return {
            result: undefined,
            successful: errors.length === 0,
            msg: errors.join("; ")
        };
    }

    public async delete_file(name: string, logical_name = "") {
        const result = this.files.delete(name, logical_name);
        this.delete_phantom_toplevel();
        this.emitterProject.emitEvent(this.name, e_event.DELETE_SOURCE);
        return result;
    }

    get_file(): t_file[] {
        return this.files.get();
    }

    public async delete_file_by_logical_name(logical_name: string): Promise<t_action_result> {
        const result = this.files.delete_by_logical_name(logical_name);
        this.delete_phantom_toplevel();
        this.emitterProject.emitEvent(this.name, e_event.DELETE_SOURCE);
        return result;
    }

    public add_logical(logical_name: string) {
        const result = this.files.add_logical(logical_name);
        this.emitterProject.emitEvent(this.name, e_event.ADD_LIBRARY);
        return result;
    }

    public delete_phantom_toplevel() {
        this.toplevel_path.get().forEach(toplevel => {
            if (this.check_if_path_in_project(toplevel) === false) {
                this.delete_toplevel_path(toplevel);
            }
        });
    }

    public clearFiles(emitEvent = true) {
        this.files.clear();
        if (emitEvent) {
            this.emitterProject.emitEvent(this.name, e_event.DELETE_SOURCE);
        }
    }

    ////////////////////////////////////////////////////////////////////////////
    // Dependency
    ////////////////////////////////////////////////////////////////////////////
    async get_dependency_graph(python_path: string): Promise<t_action_result> {
        const m_dependency = new manager_dependency.Dependency_graph();
        // const result = await m_dependency.create_dependency_graph_pyodide(this.files.get());
        const result = await m_dependency.create_dependency_graph(this.files.get(), python_path);
        return result;
    }


    async get_dependency_tree(python_path: string): Promise<t_action_result> {
        const m_dependency = new manager_dependency.Dependency_graph();
        // const result = await m_dependency.get_dependency_tree_pyodide(this.files.get());
        const result = await m_dependency.get_dependency_tree(this.files.get(), python_path);
        return result;
    }

    ////////////////////////////////////////////////////////////////////////////
    // Config
    ////////////////////////////////////////////////////////////////////////////
    public async set_config(config: e_config, emitEvent = true): Promise<void> {
        super.set_config(diff_config(config, GlobalConfigManager.getInstance().get_config()));
        this.updateTaskManager();
        if (emitEvent) {
            this.emitterProject.emitEvent(this.name, e_event.SAVE_SETTINGS);
            this.emitterProject.emitEvent(this.name, e_event.UPDATE_TASK);
        }
    }

    public get_config(): e_config {
        return merge_configs(super.get_config(), GlobalConfigManager.getInstance().get_config());
    }

    public get_diff_config(): e_config {
        return super.get_config();
    }

    ////////////////////////////////////////////////////////////////////////////
    // Utils
    ////////////////////////////////////////////////////////////////////////////
    public get_project_definition(): t_project_definition {
        const prj_definition: t_project_definition = {
            name: this.name,
            project_disk_path: this.projectDiskPath,
            project_type: this.getProjectType(),
            file_manager: this.files,
            hook_manager: this.hooks,
            parameter_manager: this.parameters,
            toplevel_path_manager: this.toplevel_path,
            watcher_manager: this.watchers,
            config: this.get_config()
        };
        return prj_definition;
    }

    public check_if_file_in_project(name: string, logical_name: string): boolean {
        const file_list = this.files.get();
        let return_value = false;
        file_list.forEach(file_inst => {
            if (file_inst.name === name && file_inst.logical_name === logical_name) {
                return_value = true;
            }
        });
        return return_value;
    }

    public check_if_path_in_project(name: string): boolean {
        const file_list = this.files.get();
        let return_value = false;
        file_list.forEach(file_inst => {
            if (file_inst.name === name) {
                return_value = true;
            }
        });
        return return_value;
    }

    /** Include internal state only when serializing a project without a reference path. */
    public get_edam_json(reference_path?: string, include_state = false) {
        const json = utils.get_edam_json(
            this.get_project_definition(),
            undefined,
            reference_path
        );

        if (include_state && reference_path === undefined) {
            const base_path = this.reference_path === ""
                ? dirname(this.projectDiskPath)
                : dirname(this.reference_path);
            const absolute_path = (name: string) => name === "" ? "" : resolve(base_path, name);
            return {
                ...json,
                teroshdl_state: {
                    library_overrides: this.files.get_library_overrides(),
                    visual_order: this.files.get_visual_order().map(key => {
                        const [name, logical_name] = JSON.parse(key) as [string, string];
                        return JSON.stringify([absolute_path(name), logical_name]);
                    }),
                    file_origins: this.files.get().filter(file => file.origins !== undefined).map(file => ({
                        name: absolute_path(file.name),
                        logical_name: file.logical_name,
                        origins: file.origins,
                        watcher_paths: (file.watcher_paths ?? []).map(absolute_path)
                    }))
                }
            };
        }
        return json;
    }

    public get_edam_yaml(reference_path?: string) {
        return utils.get_edam_yaml(this.get_project_definition(), undefined, reference_path);
    }

    private get_toml_libraries(reference_path?: string): t_toml_library[] {
        const libraries: t_toml_library[] = [];
        const vhdl_sources = this.files.get(reference_path).filter((element) => {
            return element.file_type === LANGUAGE.VHDL || file_utils.get_language_from_filepath(basename(element.name)) === LANGUAGE.VHDL;
        });
        for (const source of vhdl_sources) {
            add_to_toml_library(libraries, toml_library_name(source.logical_name), source.name);
        }
        return libraries.filter((library) => !is_vhdl_ls_library(library.name));
    }

    public get_toml(reference_path?: string) {
        return get_toml_from_libraries(this.get_toml_libraries(reference_path));
    }

    public save_edam_yaml(output_path: string) {
        const edam_yaml = this.get_edam_yaml(output_path);
        file_utils.save_file_sync(output_path, edam_yaml);
    }

    /**
     * Writes the vhdl_ls configuration.
     * @param external_libraries Libraries that are not in the project. Their files are not linted.
     * @param name_case Case of the names in the autocompletion.
     */
    public save_toml(output_path: string, hdlVersion: string, ignoreVunit: boolean, vunitPath: string,
        external_libraries: t_external_library[] = [], name_case = e_formatter_standalone_name_case.lowercase) {

        const libraries = this.get_toml_libraries();

        if (vunitPath !== "") {
            add_to_toml_library(libraries, VUNIT_LIBRARY, vunitPath);
        }
        const vunit_library = libraries.find((library) => library.name.toLowerCase() === VUNIT_LIBRARY);
        if (ignoreVunit && vunit_library !== undefined) {
            vunit_library.is_third_party = true;
        }

        for (const external_library of external_libraries) {
            const name = external_library.name.trim();
            const path = external_library.path.trim();
            if (name === "" || path === "" || is_vhdl_ls_library(name)) {
                continue;
            }
            add_to_toml_library(libraries, toml_library_name(name), path).is_third_party = true;
        }

        const preferred_case = name_case === e_formatter_standalone_name_case.uppercase ? "upper" : "lower";
        const toml_text = `standard = "${hdlVersion}"\npreferred_case = "${preferred_case}"\n`
            + get_toml_from_libraries(libraries);
        file_utils.save_file_sync(output_path, toml_text);
    }

    public saveFileList(output_path: string, hdlVersion: string, ignoreVunit: boolean, vunitPath: string) {
        const fileList = this.files.get();
        let fileListString = "";
        fileList.forEach((file) => {
            if (file.file_type === LANGUAGE.VERILOG || file.file_type === LANGUAGE.SYSTEMVERILOG) {
                fileListString += `${file.name}\n`;
            }
        });
        file_utils.save_file_sync(output_path, fileListString);
    }
    ////////////////////////////////////////////////////////////////////////////
    // Tool
    ////////////////////////////////////////////////////////////////////////////
    public async run(test_list: t_test_declaration[],
        callback: (result: t_test_result[]) => void,
        callback_stream: (stream_c: any) => void): Promise<any> {

        await this.update_compile_order();
        const prj_def = this.get_project_definition();

        return this.tools_manager.run(prj_def, test_list, this.projectDiskPath, callback, callback_stream);
    }

    private async update_compile_order(): Promise<void> {
        const python_result = await python.get_python_path(
            { "path": this.get_config().general.general.pypath });
        const compileOrderPath = this.get_config().tools.general.manual_compilation_order;
        await this.files.order(python_result.python_path, compileOrderPath);
    }

    public clean(clean_mode: e_clean_step, callback_stream: (stream_c: any) => void): any {
        const resetTaskStatus = (tasks: t_taskRep[]) => {
            tasks.forEach((task) => {
            task.status = e_taskState.IDLE;
            task.elapsed_time = undefined;
            task.percent = undefined;
            if (Array.isArray(task.children)) {
                resetTaskStatus(task.children);
            }
            });
        };
        resetTaskStatus(this._taskStateManager.getTaskList());
        this.emitUpdateStatus();
        return this.tools_manager.clean(this.get_project_definition(), clean_mode, this.projectDiskPath, callback_stream);
    }

    public async get_test_list(): Promise<t_test_declaration[]> {

        return await this.tools_manager.get_test_list(this.get_project_definition());
    }

    public getTaskStatus(): { "taskList": t_taskRep[], "currentTask": e_taskType | undefined } {
        return {
            "taskList": this.taskStateManager.getTaskList(),
            "currentTask": this.taskStateManager.getCurrentTask()
        };
    }

    public async getIpCatalog(): Promise<t_ipCatalogRep[]> {
        return [];
    }

    // eslint-disable-next-line @typescript-eslint/no-empty-function, @typescript-eslint/no-unused-vars
    public runTask(taskType: e_taskType, logger: LoggerBase,
        callback: (result: p_result) => void): ChildProcess | Promise<ChildProcess | undefined> | undefined {
        const toolName = this.get_config().tools.general.select_tool;
        if (toolName === e_tools_general_select_tool.ghdl) {
            return this.update_compile_order().then(() => {
                const startTime = Date.now();
                return runTaskGHDL(taskType, this.get_project_definition(), (result: p_result) => {
                    const taskStatus = result.successful ? e_taskState.FINISHED : e_taskState.FAILED;
                    const endTime = Date.now();
                    const elapsedTime = Math.round((endTime - startTime) / 1000); // s
                    this.taskStateManager.updateTask(taskType, taskStatus, undefined, result.successful, elapsedTime);
                    this.emitUpdateStatus();
                    callback(result);
                });
            });
        } else if (toolName === e_tools_general_select_tool.yosys) {
            return this.update_compile_order().then(() => {
                const startTime = Date.now();
                return runTaskYosys(taskType, this.get_project_definition(), logger, (result: p_result) => {
                    const taskStatus = result.successful ? e_taskState.FINISHED : e_taskState.FAILED;
                    const endTime = Date.now();
                    const elapsedTime = Math.round((endTime - startTime) / 1000); // s
                    this.taskStateManager.updateTask(taskType, taskStatus, undefined, result.successful, elapsedTime);
                    this.emitUpdateStatus();
                    callback(result);
                });
            });
        } else if (toolName === e_tools_general_select_tool.nvc) {
            return this.update_compile_order().then(() => {
                const startTime = Date.now();
                return runTasknvc(taskType, this.get_project_definition(), (result: p_result) => {
                    const taskStatus = result.successful ? e_taskState.FINISHED : e_taskState.FAILED;
                    const endTime = Date.now();
                    const elapsedTime = Math.round((endTime - startTime) / 1000); // s
                    this.taskStateManager.updateTask(taskType, taskStatus, undefined, result.successful, elapsedTime);
                    this.emitUpdateStatus();
                    callback(result);
                });
            });
        } else if (toolName === e_tools_general_select_tool.nextpnr) {
            return this.update_compile_order().then(() => {
                const startTime = Date.now();
                return runTaskNextpnr(taskType, this.get_project_definition(), logger, (result: p_result) => {
                    const taskStatus = result.successful ? e_taskState.FINISHED : e_taskState.FAILED;
                    const endTime = Date.now();
                    const elapsedTime = Math.round((endTime - startTime) / 1000); // s
                    this.taskStateManager.updateTask(taskType, taskStatus, undefined,
                        result.successful, elapsedTime);
                    this.emitUpdateStatus();
                    callback(result);
                });
            });
        }
        return undefined;
    }

    public getTaskState(nameTask: e_taskType): e_taskState | undefined {
        return this.taskStateManager.getTaskState(nameTask);
    }

    setTaskManager(taskManager: TaskStateManager) {
        this.taskStateManager = taskManager;
    }

    public updateTaskManager() {
        if (this.getProjectType() !== e_project_type.GENERIC) {
            return;
        }
        const config = this.get_config();
        const selectedTool = config.tools.general.select_tool;
        const targetFamily = selectedTool === e_tools_general_select_tool.nextpnr
            ? config.tools.nextpnr.target_family
            : undefined;
        const newTaskManager = new TaskStateManager(getTaskList(selectedTool, targetFamily));
        this.taskStateManager = newTaskManager;
        this.emitterProject.emitEvent(this.name, e_event.UPDATE_TASK);
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    public async getArtifact(_taskType: e_taskType, _reportType: e_reportType): Promise<t_test_artifact> {
        return {} as t_test_artifact;
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    public cleallAllProject(_callback:
        (result: p_result) => void): ChildProcess {
        
        this.clean(e_clean_step.Bitstream, (_stream_c: any) => {
            this.emitterProject.emitEventLog("Clean all project finished", e_event.STDOUT_INFO);
        });
        
        return {} as ChildProcess;
    }

    protected emitUpdateStatus() {
        this.emitterProject.emitEvent(this.name, e_event.UPDATE_TASK);
    }

    public async getTimingReport(_numOfPaths: number, _timingMode: e_timing_mode): Promise<t_timing_path[]> {
        return [];
    }

    public getTerminalCommand(_shellType: string): t_terminalCommandDefinition | undefined{
        return undefined;
    }
}


////////////////////////////////////////////////////////////////////////////
// Config Helpers
////////////////////////////////////////////////////////////////////////////
function get_undefined_config(): e_config {
    return create_copy_with_undefined_values(get_default_config());
}

function create_copy_with_undefined_values<T extends Record<string, any>>(obj: T): T {
    const result: Record<string, any> = {};

    for (const key in obj) {
        const value = obj[key];
        if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
            result[key] = create_copy_with_undefined_values(value);
        } else {
            result[key] = undefined as any;
        }
    }

    return result as T;
}

function merge_configs<T extends Record<string, any>>(main_config: T, default_config: T): T {

    const result: Record<string, any> = {};

    const keys = Array.from(new Set([...Object.keys(main_config), ...Object.keys(default_config)]));

    keys.forEach((key) => {
        const value1 = main_config[key];
        const value2 = default_config[key];

        if (value1 !== undefined && value2 !== undefined
            && typeof value1 === typeof value2
            && typeof value1 === 'object' && !Array.isArray(value1)) {
            // Both are object, so merge them
            result[key] = merge_configs(value1, value2);
        } else if (value1 !== undefined) {
            // Keep main one
            result[key] = value1;
        } else {
            // Use default one
            result[key] = value2;
        }
    });

    return result as T;

}

function diff_config<T extends Record<string, any>>(config1: T, config2: T): T {
    const differences: Record<string, any> = {};

    const keys = Array.from(new Set([...Object.keys(config1), ...Object.keys(config2)]));

    keys.forEach((key) => {
        const value1 = config1[key];
        const value2 = config2[key];

        if (typeof value1 === 'object' && value1 !== null
            && typeof value2 === 'object' && value2 !== null
            && !Array.isArray(value1) && !Array.isArray(value2)) {
            const nestedDifferences = diff_config(value1, value2);
            differences[key] = nestedDifferences;
        } else if (Array.isArray(value1) && Array.isArray(value2)) {
            if (value1.length === value2.length && value1.every((value, index) => isDeepStrictEqual(value, value2[index]))) {
                differences[key] = undefined;
            } else {
                differences[key] = value1;
            }
        } else if (value1 !== value2) {
            differences[key] = value1;
        } else {
            differences[key] = undefined;
        }
    });

    return differences as T;
}
