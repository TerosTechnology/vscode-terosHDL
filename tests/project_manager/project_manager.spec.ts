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

import * as paht_lib from "path";
import * as fs from "fs";
import * as os from "os";

import { e_file_origin, e_source_type, e_watcher_type, t_file } from '../../src/colibri/project_manager/common';
import { Project_manager, DEFAULT_LIBRARY } from '../../src/colibri/project_manager/project_manager';
import { LANGUAGE, VERILOG_LANG_VERSION, VHDL_LANG_VERSION } from "../../src/colibri/common/general";
import { e_formatter_standalone_name_case, get_default_config } from '../../src/colibri/config/config_declaration';
import { GlobalConfigManager } from "../../src/colibri/config/config_manager";
import { ProjectEmitter, e_event } from "../../src/colibri/project_manager/projectEmitter";
import { e_tools_general_select_tool } from '../../src/colibri/config/config_declaration';
import { e_taskState, e_taskType } from '../../src/colibri/project_manager/tool/common';
import { runTaskNextpnr } from '../../src/colibri/project_manager/tool/nextpnr/taskRunners';
import * as ghdlTaskRunners from '../../src/colibri/project_manager/tool/ghdl/taskRunners';
import * as python from '../../src/colibri/process/python';
import { LoggerBase } from '../../src/colibri/logger/logger';
import { ChildProcess } from 'child_process';
import * as file_utils from '../../src/colibri/utils/file_utils';
import { Watcher_manager } from '../../src/colibri/project_manager/list_manager/watcher';
import * as vunit_loader from '../../src/colibri/project_manager/prj_loaders/vunit_loader';
import * as vivado_loader from '../../src/colibri/project_manager/prj_loaders/vivado_loader';
import { Multi_project_manager } from '../../src/colibri/project_manager/multi_project_manager';
import { Logger } from '../../src/colibri/logger/logger';
import { SandpiperProjectManager } from '../../src/colibri/project_manager/tool/sandpiper/sandpiperProjectManager';
import { get_edam_json } from '../../src/colibri/project_manager/utils/utils';
import { get_files_from_csv } from '../../src/colibri/project_manager/prj_loaders/csv_loader';

jest.mock('../../src/colibri/project_manager/tool/nextpnr/taskRunners', () => ({
    runTaskNextpnr: jest.fn()
}));

const DEFAULT_NAME = "def_name";

describe('project_manager', () => {
    let project_manager: Project_manager;

    beforeEach(() => {
        jest.clearAllMocks();
        const emitter = new ProjectEmitter();
        project_manager = new Project_manager(DEFAULT_NAME, "", emitter, undefined);
    });

    test('dispatches nextpnr P&R and records its result', async () => {
        const taskType = e_taskType.NEXTPNR_PNR;
        const successful = true;
        const expectedState = e_taskState.FINISHED;
        GlobalConfigManager.newInstance("");
        const config = get_default_config();
        config.tools.general.select_tool = e_tools_general_select_tool.nextpnr;
        project_manager.set_config(config);
        project_manager.updateTaskManager();

        const result = {
            command: 'nextpnr',
            stdout: successful ? 'done' : '',
            stderr: successful ? '' : 'failed',
            return_value: successful ? 0 : 1,
            successful
        };
        const process = {} as ChildProcess;
        const logger = { appendLine: jest.fn() } as unknown as LoggerBase;
        const calls: string[] = [];
        jest.spyOn(python, 'get_python_path').mockResolvedValue({
            python_path: 'python',
            python_complete_path: 'python',
            stdout: '',
            stderr: '',
            successful: true,
            checkMessageList: [],
        });
        jest.spyOn(project_manager['files'], 'order').mockImplementation(async () => {
            calls.push('order');
        });
        (runTaskNextpnr as jest.Mock).mockImplementation((_task, _definition, _logger, callback) => {
            calls.push('runner');
            callback(result);
            return process;
        });
        const callback = jest.fn();

        const returnedProcess = await project_manager.runTask(taskType, logger, callback);

        expect(runTaskNextpnr).toHaveBeenCalledWith(taskType, expect.any(Object), logger, expect.any(Function));
        expect(returnedProcess).toBe(process);
        expect(callback).toHaveBeenCalledWith(result);
        expect(project_manager.getTaskState(taskType)).toBe(expectedState);
        expect(calls).toEqual(['order', 'runner']);
    });

    test('calculates compile order before starting GHDL tasks', async () => {
        const config = get_default_config();
        config.tools.general.select_tool = e_tools_general_select_tool.ghdl;
        project_manager.set_config(config);
        const calls: string[] = [];
        const process = {} as ChildProcess;
        jest.spyOn(python, 'get_python_path').mockResolvedValue({
            python_path: 'python',
            python_complete_path: 'python',
            stdout: '',
            stderr: '',
            successful: true,
            checkMessageList: [],
        });
        jest.spyOn(project_manager['files'], 'order').mockImplementation(async () => {
            calls.push('order');
        });
        jest.spyOn(ghdlTaskRunners, 'runTaskGHDL').mockImplementation(() => {
            calls.push('runner');
            return process;
        });

        await project_manager.runTask(e_taskType.GHDL_ANALYZE,
            {} as LoggerBase, jest.fn());

        expect(calls).toEqual(['order', 'runner']);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('skips malformed CSV lines and keeps valid rows', () => {
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        try {
            fs.writeFileSync(
                csvPath,
                'work,first.vhd\nwork,bad.vhd,extra\nwork,trailing.vhd,\nwork,second.vhd\n'
            );

            const result = get_files_from_csv(csvPath, false);

            expect(result.successful).toBe(true);
            expect(result.file_list.map(file => file.name)).toEqual([
                paht_lib.join(directory, 'first.vhd'),
                paht_lib.join(directory, 'second.vhd'),
            ]);
        } finally {
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('restores watcher libraries and visual order after sequential reload', async () => {
        GlobalConfigManager.newInstance("");
        const buildDirectory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-'));
        const firstPath = '/project/first.vhd';
        const secondPath = '/project/second.vhd';
        const calls: string[] = [];
        const source = (name: string): t_file => ({
                name,
                is_include_file: false,
                include_path: '',
                logical_name: 'work',
                is_manual: false,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            });
        jest.spyOn(file_utils, 'check_if_path_exist').mockReturnValue(true);
        jest.spyOn(vunit_loader, 'get_files_from_vunit').mockImplementation(async () => {
            calls.push('vunit-start');
            await Promise.resolve();
            calls.push('vunit-end');
            return { successful: true, msg: '', file_list: [source(firstPath)] };
        });
        jest.spyOn(vivado_loader, 'get_files_from_vivado').mockImplementation(async () => {
            calls.push('vivado-start');
            calls.push('vivado-end');
            return { successful: true, msg: '', file_list: [source(secondPath)] };
        });
        const saved = {
            ...project_manager.get_edam_json(),
            watchers: [
                { path: '/project/vunit.py', watcher_type: e_watcher_type.VUNIT },
                { path: '/project/vivado.xpr', watcher_type: e_watcher_type.VIVADO },
            ],
            teroshdl_state: {
                library_overrides: [{ name: firstPath, original_library: 'work', target_library: 'custom' }],
                visual_order: [JSON.stringify([secondPath, 'work']), JSON.stringify([firstPath, 'custom'])],
            },
        };

        let restored: Project_manager | undefined;
        try {
            restored = await Project_manager.fromJson(
                saved, '/project/config.json', new ProjectEmitter(), buildDirectory
            );

            expect(calls).toEqual(['vunit-start', 'vunit-end', 'vivado-start', 'vivado-end']);
            expect(restored.get_project_definition().file_manager.get_by_logical_name()
                .flatMap(library => library.file_list)
                .filter(file => file.name !== "")
                .map(file => [file.name, file.logical_name])).toEqual([
                [firstPath, 'custom'],
                [secondPath, 'work'],
            ]);
            expect(restored.get_file().map(file => [file.name, file.logical_name])).toEqual([
                [firstPath, 'custom'],
                [secondPath, 'work'],
            ]);
            expect(restored.get_project_definition().file_manager.get_compile_order()
                .map(file => file.name)).toEqual([
                firstPath,
                secondPath,
            ]);
        } finally {
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(buildDirectory, { recursive: true, force: true });
        }
    });

    test('persists visual order separately from canonical and compile order', async () => {
        GlobalConfigManager.newInstance("");
        const buildDirectory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-'));
        const pkgPath = '/project/pkg.vhd';
        const topPath = '/project/top.vhd';
        const source = (name: string): t_file => ({
            name,
            is_include_file: false,
            include_path: '',
            logical_name: 'work',
            is_manual: true,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        });
        jest.spyOn(file_utils, 'check_if_path_exist').mockReturnValue(true);
        await project_manager.add_file(source(pkgPath));
        await project_manager.add_file(source(topPath));
        await project_manager.move_and_reorder_files([
            { name: topPath, logical_name: 'work' },
        ], 'work', 0);

        let restored: Project_manager | undefined;
        try {
            restored = await Project_manager.fromJson(
                project_manager.get_edam_json(undefined, true), '/project/config.json',
                new ProjectEmitter(), buildDirectory
            );
            const fileManager = restored.get_project_definition().file_manager;

            expect(fileManager.get_by_logical_name()[0].file_list.map(file => file.name)).toEqual([
                topPath,
                pkgPath,
            ]);
            expect(restored.get_file().map(file => file.name)).toEqual([pkgPath, topPath]);
            expect(fileManager.get_compile_order().map(file => file.name)).toEqual([pkgPath, topPath]);
        } finally {
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(buildDirectory, { recursive: true, force: true });
        }
    });

    test('restores duplicate files and watchers while ignoring corrupt origins', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-'));
        const watcherPath = paht_lib.join(directory, 'files.csv');
        fs.writeFileSync(watcherPath, '');
        const savedFile = {
            name: 'source.vhd',
            logical_name: 'work',
            is_include_file: false,
            include_path: '',
            is_manual: false,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };
        const saved = {
            ...project_manager.get_edam_json(),
            files: [savedFile, savedFile],
            watchers: [
                { path: '', watcher_type: e_watcher_type.CSV },
                { path: 'files.csv', watcher_type: e_watcher_type.CSV },
                { path: 'files.csv', watcher_type: e_watcher_type.CSV },
            ],
            teroshdl_state: {
                file_origins: [
                    { name: 'source.vhd', logical_name: 'work', origins: [e_file_origin.OTHER], watcher_paths: [] },
                    { name: 'source.vhd', logical_name: 'work', origins: ['invalid'], watcher_paths: [] },
                ],
            },
        };
        let restored: Project_manager | undefined;

        try {
            restored = await Project_manager.fromJson(
                saved, paht_lib.join(directory, 'project.json'), new ProjectEmitter(), directory
            );
            expect(restored.get_file().filter(file => file.name !== '')).toHaveLength(1);
            expect(restored.get_file().find(file => file.name !== '')?.origins).toBeUndefined();
            expect(restored.get_project_definition().watcher_manager.get()).toHaveLength(1);
            expect(restored.get_project_definition().watcher_manager.get()[0].path).toBe(watcherPath);
        } finally {
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('keeps the first duplicate file origin and ignores origins for missing files', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-'));
        const saved = {
            ...project_manager.get_edam_json(),
            files: [{
                name: 'source.vhd',
                logical_name: 'work',
                is_include_file: false,
                include_path: '',
                is_manual: false,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            }],
            teroshdl_state: {
                file_origins: [
                    { name: 'source.vhd', logical_name: 'work', origins: [e_file_origin.OTHER], watcher_paths: [] },
                    { name: 'source.vhd', logical_name: 'work', origins: [e_file_origin.UNKNOWN], watcher_paths: [] },
                    { name: 'missing.vhd', logical_name: 'work', origins: [e_file_origin.OTHER], watcher_paths: [] },
                ],
            },
        };
        let restored: Project_manager | undefined;
        try {
            restored = await Project_manager.fromJson(
                saved, paht_lib.join(directory, 'project.json'), new ProjectEmitter(), directory
            );
            expect(restored.get_file().find(file => file.name !== '')?.origins).toEqual([
                e_file_origin.OTHER,
            ]);
        } finally {
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('loading a project without watchers preserves its automatic files', async () => {
        GlobalConfigManager.newInstance("");
        const buildDirectory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-'));
        const file: t_file = {
            name: '/project/source.vhd',
            is_include_file: false,
            include_path: '',
            logical_name: 'work',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };
        await project_manager.add_file(file);

        let restored: Project_manager | undefined;
        try {
            restored = await Project_manager.fromJson(
                project_manager.get_edam_json(undefined, true), '/project/config.json',
                new ProjectEmitter(), buildDirectory
            );
            expect(restored.get_file()).toEqual([file]);
        } finally {
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(buildDirectory, { recursive: true, force: true });
        }
    });

    test('serializes watcher refreshes and continues after a failure', async () => {
        let release: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        const calls: string[] = [];
        const watcherManager = new Watcher_manager(async path => {
            calls.push(`${path}-start`);
            if (path === 'first') {
                await gate;
                calls.push('first-end');
                throw new Error('reload failed');
            }
            calls.push('second-end');
        }, undefined);

        const first = watcherManager.refresh('first');
        const second = watcherManager.refresh('second');
        await Promise.resolve();
        expect(calls).toEqual(['first-start']);
        release();
        await expect(first).rejects.toThrow('reload failed');
        await second;
        expect(calls).toEqual(['first-start', 'first-end', 'second-start', 'second-end']);
    });

    test('reopens CSV watchers and removes only sources unique to deleted watchers', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-'));
        const firstWatcher = paht_lib.join(directory, 'first.csv');
        const secondWatcher = paht_lib.join(directory, 'second.csv');
        const firstSource = paht_lib.join(directory, 'first.vhd');
        const sharedSource = paht_lib.join(directory, 'shared.vhd');
        const manualSource = paht_lib.join(directory, 'manual.vhd');
        const configPath = paht_lib.join(directory, 'projects.json');
        const restoredProjects: Project_manager[] = [];

        try {
            for (const source of [firstSource, sharedSource, manualSource]) {
                fs.writeFileSync(source, '');
            }
            fs.writeFileSync(firstWatcher, 'work,first.vhd\nwork,shared.vhd\n');
            fs.writeFileSync(secondWatcher, 'work,shared.vhd\n');
            project_manager.add_logical('empty_library');
            await project_manager.add_file({
                name: manualSource,
                is_include_file: false,
                include_path: '',
                logical_name: 'work',
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            });
            project_manager.add_file_to_watcher({ path: firstWatcher, watcher_type: e_watcher_type.CSV }, false);
            project_manager.add_file_to_watcher({ path: secondWatcher, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            expect((await project_manager.move_and_reorder_files([
                { name: firstSource, logical_name: 'work' },
            ], 'custom', 0)).successful).toBe(true);
            expect((await project_manager.move_and_reorder_files([
                { name: sharedSource, logical_name: 'work' },
            ], 'work', 0)).successful).toBe(true);
            const expected = project_manager.get_file().map(file => [file.name, file.logical_name]);

            const externalEdam = project_manager.get_edam_json();
            expect(externalEdam).not.toHaveProperty('teroshdl_state');
            expect(externalEdam.files.every(file => !('origins' in file) && !('watcher_paths' in file))).toBe(true);
            expect(project_manager.get_edam_json(undefined, false)).not.toHaveProperty('teroshdl_state');
            expect(project_manager.get_edam_json(configPath, true)).not.toHaveProperty('teroshdl_state');
            expect(project_manager.get_edam_json(undefined, true)).toEqual(expect.objectContaining({
                teroshdl_state: expect.objectContaining({
                    library_overrides: expect.arrayContaining([
                        expect.objectContaining({ name: firstSource, original_library: 'work', target_library: 'custom' }),
                    ]),
                    visual_order: expect.arrayContaining([JSON.stringify([sharedSource, 'work'])]),
                    file_origins: expect.arrayContaining([
                        expect.objectContaining({
                            name: sharedSource, logical_name: 'work',
                            origins: [e_file_origin.WATCHER], watcher_paths: [firstWatcher, secondWatcher],
                        }),
                    ]),
                }),
            }));

            const emitter = new ProjectEmitter();
            const manager = new Multi_project_manager(emitter, configPath);
            manager.add_project(project_manager);
            manager.save();
            const reopened = new Multi_project_manager(emitter, configPath);
            await reopened.load(emitter, directory);
            const restored = reopened.get_project_by_name(DEFAULT_NAME);
            restoredProjects.push(restored);
            expect(restored.get_file().map(file => [file.name, file.logical_name])).toEqual(expected);
            expect(restored.get_file().find(file => file.name === sharedSource)).toEqual(expect.objectContaining({
                origins: [e_file_origin.WATCHER],
                watcher_paths: [firstWatcher, secondWatcher],
            }));
            const restoredExternalEdam = get_edam_json(restored.get_project_definition(), undefined);
            expect(restoredExternalEdam.files.every(file => !('origins' in file) && !('watcher_paths' in file))).toBe(true);

            expect(restored.delete_file_in_watcher(firstWatcher).successful).toBe(true);
            await restored.refresh_watchers();
            expect(restored.get_file().map(file => file.name)).toEqual(['', manualSource, sharedSource]);
            expect(restored.delete_file_in_watcher(secondWatcher).successful).toBe(true);
            await restored.refresh_watchers();
            expect(restored.get_file().map(file => file.name)).toEqual(['', manualSource]);
            expect([firstSource, sharedSource, manualSource].every(source => fs.existsSync(source))).toBe(true);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            for (const project of restoredProjects) {
                await project['watchers']['watcher_manager'].close();
            }
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('restores visual order when project-list and source references use different directories', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-visual-order-'));
        const sourceDirectory = paht_lib.join(directory, 'sources');
        const storageDirectory = paht_lib.join(directory, 'storage');
        const projectDiskPath = paht_lib.join(directory, 'build');
        const yamlPath = paht_lib.join(directory, 'project.yml');
        const projectListPath = paht_lib.join(storageDirectory, 'projects.json');
        const firstSource = paht_lib.join(sourceDirectory, 'first.vhd');
        const secondSource = paht_lib.join(sourceDirectory, 'second.vhd');
        const emitter = new ProjectEmitter();
        const projectsToClose: Project_manager[] = [];

        fs.mkdirSync(sourceDirectory, { recursive: true });
        fs.mkdirSync(storageDirectory, { recursive: true });
        fs.writeFileSync(firstSource, '');
        fs.writeFileSync(secondSource, '');

        try {
            const project = new Project_manager(DEFAULT_NAME, projectDiskPath, emitter, directory);
            projectsToClose.push(project);
            const source = (name: string): t_file => ({
                name,
                is_include_file: false,
                include_path: '',
                logical_name: '',
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            });
            await project.add_file(source(firstSource));
            await project.add_file(source(secondSource));
            expect((await project.move_and_reorder_files([
                { name: secondSource, logical_name: '' },
            ], '', 0)).successful).toBe(true);

            const loadedFromYaml = await Project_manager.fromJson(
                project.get_edam_json(undefined, true), yamlPath, emitter, directory
            );
            projectsToClose.push(loadedFromYaml);
            const projectList = new Multi_project_manager(emitter, projectListPath);
            projectList.add_project(loadedFromYaml);
            projectList.save();
            const savedProject = JSON.parse(fs.readFileSync(projectListPath, 'utf8')).project_list[0];
            expect(savedProject.teroshdl_state.visual_order.map((key: string) => JSON.parse(key)[0]))
                .toEqual([secondSource, firstSource]);

            const restoredList = new Multi_project_manager(emitter, projectListPath);
            await restoredList.load(emitter, directory);
            const restored = restoredList.get_project_by_name(DEFAULT_NAME);
            projectsToClose.push(restored);

            const restoredFiles = restored.get_project_definition().file_manager
                .get_by_logical_name().find(library => library.name === '')?.file_list ?? [];
            expect(restoredFiles.map(file => file.name)).toEqual([secondSource, firstSource]);
        } finally {
            for (const project of projectsToClose) {
                await project['watchers']['watcher_manager'].close();
            }
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('restores watcher provenance before refreshing across project-list directories', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-paths-'));
        const sourceDirectory = paht_lib.join(directory, 'sources');
        const storageDirectory = paht_lib.join(directory, 'nested', 'storage');
        const projectDiskPath = paht_lib.join(directory, 'build');
        const yamlPath = paht_lib.join(sourceDirectory, 'project.yml');
        const projectListPath = paht_lib.join(storageDirectory, 'projects.json');
        const csvPath = paht_lib.join(sourceDirectory, 'files.csv');
        const watchedSource = paht_lib.join(sourceDirectory, 'source.vhd');
        const emitter = new ProjectEmitter();
        const projectsToClose: Project_manager[] = [];
        fs.mkdirSync(sourceDirectory, { recursive: true });
        fs.mkdirSync(storageDirectory, { recursive: true });
        fs.writeFileSync(watchedSource, '');

        const warning = jest.spyOn(Logger.logger, 'warn').mockImplementation(() => {});
        try {
            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            const project = new Project_manager('watcher_paths', projectDiskPath, emitter, directory);
            projectsToClose.push(project);
            project.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project.refresh_watchers();

            const loadedFromYaml = await Project_manager.fromJson(
                project.get_edam_json(undefined, true), yamlPath, emitter, directory
            );
            projectsToClose.push(loadedFromYaml);
            const projectList = new Multi_project_manager(emitter, projectListPath);
            projectList.add_project(loadedFromYaml);
            projectList.save();

            const savedProject = JSON.parse(fs.readFileSync(projectListPath, 'utf8')).project_list[0];
            expect(savedProject.teroshdl_state.file_origins[0]).toEqual(expect.objectContaining({
                name: watchedSource,
                watcher_paths: [csvPath],
            }));

            for (const projectToClose of projectsToClose) {
                await projectToClose['watchers']['watcher_manager'].close();
            }
            projectsToClose.length = 0;
            fs.writeFileSync(csvPath, '');

            const restoredList = new Multi_project_manager(emitter, projectListPath);
            await restoredList.load(emitter, directory);
            const restored = restoredList.get_project_by_name('watcher_paths');
            projectsToClose.push(restored);

            expect(restored.get_file().map(file => file.name)).not.toContain(watchedSource);
            expect(warning.mock.calls.flat().join('\n')).not.toMatch(/missing file|ignoring/i);
        } finally {
            for (const project of projectsToClose) {
                await project['watchers']['watcher_manager'].close();
            }
            warning.mockRestore();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('removes sources from a missing watcher while refreshing the remaining watchers', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-failure-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        const validCsvPath = paht_lib.join(directory, 'valid-files.csv');
        const source = paht_lib.join(directory, 'source.vhd');
        const validSource = paht_lib.join(directory, 'valid-source.vhd');
        const changedSource = paht_lib.join(directory, 'changed-source.vhd');
        let restored: Project_manager | undefined;
        const warningLog = jest.spyOn(Logger.logger, 'warn').mockImplementation(() => {});
        try {
            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            fs.writeFileSync(validCsvPath, 'work,valid-source.vhd\n');
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            project_manager.add_file_to_watcher(
                { path: validCsvPath, watcher_type: e_watcher_type.CSV }, false
            );
            await project_manager.refresh_watchers();
            expect(project_manager.get_file().map(file => file.name)).toEqual([source, validSource]);
            const saved = project_manager.get_edam_json(undefined, true);
            fs.renameSync(csvPath, `${csvPath}.missing`);
            fs.writeFileSync(validCsvPath, 'work,changed-source.vhd\n');
            await project_manager.refresh_watchers();
            expect(project_manager.get_file().map(file => file.name)).toEqual([changedSource]);
            expect(warningLog).toHaveBeenCalledWith(
                expect.stringContaining(`Watcher file does not exist: ${csvPath}`)
            );

            restored = await Project_manager.fromJson(saved, paht_lib.join(directory, 'projects.json'),
                new ProjectEmitter(), directory);
            expect(restored.get_file().map(file => file.name)).toEqual([changedSource]);
            expect(warningLog).toHaveBeenCalledWith(
                expect.stringContaining(`Watcher file does not exist: ${csvPath}`)
            );

            fs.renameSync(`${csvPath}.missing`, csvPath);
            await project_manager.refresh_watchers();
            expect(project_manager.get_file().map(file => file.name)).toEqual([source, changedSource]);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            warningLog.mockRestore();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('refreshes valid watchers when another watcher import fails', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-error-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        const vunitPath = paht_lib.join(directory, 'run.py');
        const changedSource = paht_lib.join(directory, 'changed.vhd');
        const warningLog = jest.spyOn(Logger.logger, 'warn').mockImplementation(() => {});
        try {
            fs.writeFileSync(csvPath, 'work,original.vhd\n');
            fs.writeFileSync(vunitPath, '');
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            fs.writeFileSync(csvPath, 'work,changed.vhd\n');
            project_manager.add_file_to_watcher({ path: vunitPath, watcher_type: e_watcher_type.VUNIT }, false);
            jest.spyOn(vunit_loader, 'get_files_from_vunit').mockResolvedValue({
                successful: false,
                msg: 'import failed',
                file_list: [],
            });

            await project_manager.refresh_watchers();
            expect(project_manager.get_file().map(file => file.name)).toEqual([changedSource]);
            expect(warningLog).toHaveBeenCalledWith(expect.stringContaining('import failed'));
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            warningLog.mockRestore();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test.each([true, false])('watches the run.py after importing it (successful: %s)', async (successful) => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-vunit-import-'));
        const vunitPath = paht_lib.join(directory, 'run.py');
        const source = paht_lib.join(directory, 'tb.vhd');
        jest.spyOn(vunit_loader, 'get_files_from_vunit').mockImplementation(async (_config, _path, is_manual) => ({
            successful,
            msg: '',
            file_list: successful ? [{
                name: source, logical_name: 'lib', is_manual,
                is_include_file: false, include_path: '', file_type: LANGUAGE.VHDL,
                file_version: file_utils.get_default_version_for_filepath(source),
                source_type: e_source_type.SIMULATION,
            }] : [],
        }));
        try {
            fs.writeFileSync(vunitPath, '');
            await project_manager.add_file_from_vunit(vunitPath, true);
            expect(project_manager['watchers'].get()).toEqual(
                successful ? [{ path: vunitPath, watcher_type: e_watcher_type.VUNIT }] : []);

            // The files are not repeated or lost when the run.py changes
            await project_manager.refresh_watchers();
            expect(project_manager.get_file().map(file => [file.name, file.is_manual])).toEqual(
                successful ? [[source, true]] : []);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('rejects conflicting watcher metadata without applying any part of the refresh', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-conflict-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        const vunitPath = paht_lib.join(directory, 'run.py');
        const sharedSource = paht_lib.join(directory, 'shared.vhd');
        try {
            fs.writeFileSync(csvPath, 'work,original.vhd\n');
            fs.writeFileSync(vunitPath, '');
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            const previous = JSON.parse(JSON.stringify(project_manager.get_file()));
            fs.writeFileSync(csvPath, 'work,shared.vhd\n');
            project_manager.add_file_to_watcher({ path: vunitPath, watcher_type: e_watcher_type.VUNIT }, false);
            jest.spyOn(vunit_loader, 'get_files_from_vunit').mockResolvedValue({
                successful: true,
                msg: '',
                file_list: [{
                    name: sharedSource, logical_name: 'work', is_manual: false,
                    is_include_file: false, include_path: '', file_type: LANGUAGE.VHDL,
                    file_version: file_utils.get_default_version_for_filepath(sharedSource),
                    source_type: e_source_type.SIMULATION,
                }],
            });

            await expect(project_manager.refresh_watchers()).rejects.toThrow('Conflicting file metadata');
            expect(JSON.parse(JSON.stringify(project_manager.get_file()))).toEqual(previous);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('skips invalid CSV rows while refreshing valid watcher entries', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-invalid-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        try {
            fs.writeFileSync(csvPath, 'work,original.vhd\n');
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            fs.writeFileSync(csvPath, 'work,changed.vhd\nwork,bad,extra\n');

            await project_manager.refresh_watchers();
            expect(JSON.parse(JSON.stringify(project_manager.get_file())).map((file: t_file) => file.name))
                .toEqual([paht_lib.join(directory, 'changed.vhd')]);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('retains a manually added watcher source and unrelated automatic sources', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-manual-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        try {
            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            const unrelated: t_file = {
                name: paht_lib.join(directory, 'legacy.vhd'), logical_name: 'work', is_manual: false,
                is_include_file: false, include_path: '', file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008, source_type: e_source_type.NONE,
            };
            await project_manager.add_file(unrelated);
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            const watched = project_manager.get_file().find(file => file.name !== unrelated.name);
            expect(watched).toBeDefined();
            if (watched === undefined) {
                throw new Error('Expected watcher source');
            }
            expect((await project_manager.add_file_from_array([{
                ...watched, is_manual: true, origins: undefined, watcher_paths: undefined,
            }])).successful)
                .toBe(true);
            project_manager.delete_file_in_watcher(csvPath);
            await project_manager.refresh_watchers();
            expect(project_manager.get_file().map(file => [file.name, file.is_manual])).toEqual([
                [unrelated.name, false],
                [watched.name, true],
            ]);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('cleans unknown legacy provenance when reopening and deleting its watcher', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-legacy-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        let restored: Project_manager | undefined;
        try {
            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            const legacy = JSON.parse(JSON.stringify(project_manager.get_edam_json(undefined, true)));
            delete legacy.teroshdl_state.file_origins;
            restored = await Project_manager.fromJson(legacy, paht_lib.join(directory, 'project.json'),
                new ProjectEmitter(), directory);
            restored.delete_file_in_watcher(csvPath);
            await restored.refresh_watchers();
            expect(restored.get_file()).toHaveLength(0);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('removes legacy automatic files when a successful watcher refresh no longer includes them', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        let restored: Project_manager | undefined;
        try {
            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            const legacy = JSON.parse(JSON.stringify(project_manager.get_edam_json(undefined, true)));
            delete legacy.teroshdl_state.file_origins;
            fs.writeFileSync(csvPath, '');

            restored = await Project_manager.fromJson(
                legacy, paht_lib.join(directory, 'project.json'), new ProjectEmitter(), directory
            );
            expect(restored.get_file()).toHaveLength(0);

            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            await restored.refresh_watchers();
            expect(restored.get_file()[0].origins).toEqual([e_file_origin.WATCHER]);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('reconciles persisted watcher contributions when no watchers remain', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-reconcile-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        let restored: Project_manager | undefined;
        try {
            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            project_manager.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project_manager.refresh_watchers();
            project_manager.delete_file_in_watcher(csvPath);
            const saved = project_manager.get_edam_json(undefined, true);
            restored = await Project_manager.fromJson(saved, paht_lib.join(directory, 'project.json'),
                new ProjectEmitter(), directory);
            expect(restored.get_file()).toHaveLength(0);
        } finally {
            await project_manager['watchers']['watcher_manager'].close();
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('restores Sandpiper watcher provenance before refreshing', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-sandpiper-watcher-'));
        const storageDirectory = paht_lib.join(directory, 'nested', 'storage');
        const csvPath = paht_lib.join(directory, 'files.csv');
        const project = new SandpiperProjectManager('sandpiper', new ProjectEmitter(), directory);
        let restored: SandpiperProjectManager | undefined;
        fs.mkdirSync(storageDirectory, { recursive: true });
        const warning = jest.spyOn(Logger.logger, 'warn').mockImplementation(() => {});
        try {
            fs.writeFileSync(csvPath, 'work,source.vhd\n');
            project.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await project.refresh_watchers();
            const saved = project.get_edam_json(undefined, true);
            fs.writeFileSync(csvPath, '');
            restored = await SandpiperProjectManager.fromJson(saved,
                paht_lib.join(storageDirectory, 'project.json'), new ProjectEmitter());
            expect(restored.get_file()).toHaveLength(0);
            expect(warning.mock.calls.flat().join('\n')).not.toMatch(/missing file|ignoring/i);
        } finally {
            await project['watchers']['watcher_manager'].close();
            if (restored !== undefined) {
                await restored['watchers']['watcher_manager'].close();
            }
            warning.mockRestore();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('reloads sources when a watched CSV change event is emitted', async () => {
        GlobalConfigManager.newInstance("");
        const directory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teros-watcher-event-'));
        const csvPath = paht_lib.join(directory, 'files.csv');
        const watchedProject = new Project_manager('watched', '', new ProjectEmitter(), undefined);
        try {
            fs.writeFileSync(csvPath, 'work,first.vhd\n');
            watchedProject.add_file_to_watcher({ path: csvPath, watcher_type: e_watcher_type.CSV }, false);
            await watchedProject.refresh_watchers();
            fs.writeFileSync(csvPath, 'work,second.vhd\n');
            watchedProject['watchers']['watcher_manager'].emit('change', csvPath);
            await watchedProject.refresh_watchers();
            expect(watchedProject.get_file().map(file => file.name)).toEqual([
                paht_lib.join(directory, 'second.vhd'),
            ]);
        } finally {
            await watchedProject['watchers']['watcher_manager'].close();
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    test('rename', () => {
        const new_name = "sancho_panza";

        expect(project_manager.get_name()).toBe(DEFAULT_NAME);
        project_manager.rename(new_name);
        expect(project_manager.get_name()).toBe(new_name);
    });

    test('add_toplevel_path', () => {
        project_manager.add_toplevel_path("path1");
        expect(project_manager.get_toplevel_path()).toStrictEqual(["path1"]);

        project_manager.add_toplevel_path("path2");
        expect(project_manager.get_toplevel_path()).toStrictEqual(["path2"]);
    });

    test('a project without top level is restored without top level', async () => {
        const buildDirectory = fs.mkdtempSync(paht_lib.join(os.tmpdir(), 'teroshdl-toplevel-'));
        const saved = project_manager.get_edam_json();
        const restored = await Project_manager.fromJson(
            saved, paht_lib.join(buildDirectory, 'config.json'), new ProjectEmitter(), buildDirectory
        );
        try {
            expect(restored.get_toplevel_path()).toStrictEqual([]);
        } finally {
            await restored['watchers']['watcher_manager'].close();
            fs.rmSync(buildDirectory, { recursive: true, force: true });
        }
    });

    test('delete_toplevel_path', () => {
        project_manager.add_toplevel_path("path1");
        project_manager.delete_toplevel_path("path1");
        expect(project_manager.get_toplevel_path()).toStrictEqual([]);
    });

    test('add_file', () => {
        const file_0: t_file = {
            name: 'file_0',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_0',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_1: t_file = {
            name: 'file_1',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        project_manager.add_file(file_0);
        expect(project_manager.get_file()[0].name).toStrictEqual(file_0.name);

        project_manager.add_file(file_1);
        expect(project_manager.get_file()[1].name).toStrictEqual(file_1.name);
    });

    test('delete_file', async () => {
        const file_0: t_file = {
            name: 'file_0',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_0',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_1: t_file = {
            name: 'file_1',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_2: t_file = {
            name: 'file_2',
            is_include_file: false,
            include_path: '',
            logical_name: '',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        project_manager.add_file(file_0);
        project_manager.add_file(file_1);
        project_manager.add_file(file_2);

        const result_0 = await project_manager.delete_file("file_0", "logical_0");
        expect(project_manager.get_file()[0].name).toStrictEqual(file_1.name);
        expect(result_0.successful).toBe(true);

        const result_1 = await project_manager.delete_file("file_1", "logical_5");
        expect(result_1.successful).toBe(false);

        const result_2 = await project_manager.delete_file("file_1", "logical_1");
        expect(project_manager.get_file()[0].name).toStrictEqual(file_2.name);
        expect(result_2.successful).toBe(true);

        const result_3 = await project_manager.delete_file("file_2");
        expect(project_manager.get_file()).toStrictEqual([]);
        expect(result_3.successful).toBe(true);
    });

    test('delete_file_by_logical_name', async () => {
        const file_0: t_file = {
            name: 'file_0',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_1: t_file = {
            name: 'file_1',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_2: t_file = {
            name: 'file_2',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_2',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        project_manager.add_file(file_0);
        project_manager.add_file(file_1);
        project_manager.add_file(file_2);

        const result_0 = await project_manager.delete_file_by_logical_name("logical_1");
        expect(project_manager.get_file()[0].name).toStrictEqual(file_2.name);
        expect(result_0.successful).toBe(true);

        const result_1 = await project_manager.delete_file_by_logical_name("logical_1");
        expect(result_1.successful).toBe(false);
    });

    test('add_logical', () => {
        const logical_0 = "logical_0";
        const logical_1 = "logical_1";

        project_manager.add_logical(logical_0);
        expect(project_manager.get_file()[0].logical_name).toStrictEqual(logical_0);

        project_manager.add_logical(logical_1);
        expect(project_manager.get_file()[1].logical_name).toStrictEqual(logical_1);
    });


    test('check_if_file_in_project', () => {
        const file_0: t_file = {
            name: 'file_0',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_1: t_file = {
            name: 'file_1',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        project_manager.add_file(file_0);
        project_manager.add_file(file_1);

        expect(project_manager.check_if_file_in_project("file_0", "logical_1")).toBe(true);
        expect(project_manager.check_if_file_in_project("file_1", "logical_1")).toBe(true);
        expect(project_manager.check_if_file_in_project("file_2", "logical_1")).toBe(false);
        expect(project_manager.check_if_file_in_project("file_0", "logical_2")).toBe(false);
    });

    test('check_if_path_in_project', () => {
        const file_0: t_file = {
            name: 'file_0',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_1: t_file = {
            name: 'file_1',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        project_manager.add_file(file_0);
        project_manager.add_file(file_1);

        expect(project_manager.check_if_path_in_project("file_0")).toBe(true);
    });

    test('get_project_definition', () => {
        const file_0: t_file = {
            name: 'file_0',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        const file_1: t_file = {
            name: 'file_1',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        project_manager.add_file(file_0);
        project_manager.add_file(file_1);

        GlobalConfigManager.newInstance("");
        const project_definition = project_manager.get_project_definition();
        expect(project_definition.name).toBe(DEFAULT_NAME);
        expect(project_definition.file_manager.get()[0].name).toBe(file_0.name);
        expect(project_definition.file_manager.get()[1].name).toBe(file_1.name);
    });

    test('delete_phantom_toplevel', () => {
        const file_0: t_file = {
            name: 'file_0',
            is_include_file: false,
            include_path: '',
            logical_name: 'logical_1',
            is_manual: false,
            file_type: LANGUAGE.VHDL,
            file_version: VHDL_LANG_VERSION.v2008,
            source_type: e_source_type.NONE,
        };

        project_manager.add_file(file_0);
        project_manager.add_toplevel_path(file_0.name);

        expect(project_manager.get_toplevel_path()[0]).toBe(file_0.name);

        project_manager.delete_file(file_0.name, file_0.logical_name);
        project_manager.delete_phantom_toplevel();

        expect(project_manager.get_toplevel_path()).toStrictEqual([]);
    });

    test('add_file_from_csv', () => {
        const csv_path = paht_lib.join(__dirname, "helpers", "prj.csv");
        const is_manual = false;

        const result = project_manager.add_file_from_csv(csv_path, is_manual);
        expect(result.successful).toBe(true);

        expect(project_manager.get_file()[0].name).toBe("/my/file_0.vhd");
        expect(project_manager.get_file()[0].logical_name).toBe("");
        expect(project_manager.get_file()[0].is_manual).not.toBeTruthy();

        expect(project_manager.get_file()[1].name).toBe("/my/file_1.vhd");
        expect(project_manager.get_file()[1].logical_name).toBe("sample_lib");

        expect(project_manager.get_file()[2].name).toBe("/my/file_2.vhd");
        expect(project_manager.get_file()[1].logical_name).toBe("sample_lib");
    });

    test('set_config, get_config', () => {
        GlobalConfigManager.newInstance("");

        const new_config = get_default_config();
        new_config.tools.ghdl.installation_path = "ghdl_path";

        project_manager.set_config(new_config);
        expect(project_manager.get_config()).toStrictEqual(new_config);
    });


    describe('get_toml', () => {
        const toml_header = "[libraries]";

        function remove_spaces(text: string): string {
            return text.replace(/\s/g, '');
        }

        it("should successfully handled a project without sources", () => {
            const expected = toml_header + `${DEFAULT_LIBRARY}.files=[]`;
            expect(remove_spaces(project_manager.get_toml())).toBe(expected);
        });

        it("should successfully handled a project without vhdl sources", async () => {
            await project_manager.add_file(<t_file>{
                name: "file",
                is_include_file: false,
                include_path: "",
                logical_name: "a",
                is_manual: true,
                file_type: LANGUAGE.VERILOG,
                file_version: VERILOG_LANG_VERSION.v2000,
            });
            const expected = toml_header + `${DEFAULT_LIBRARY}.files=[]`;
            expect(remove_spaces(project_manager.get_toml())).toBe(expected);
        });

        it("should handled a project with empty lib name", async () => {
            await project_manager.add_file(<t_file>{
                name: "file",
                is_include_file: false,
                include_path: "",
                logical_name: "",
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2000,
            });

            expect(remove_spaces(project_manager.get_toml())).toEqual(remove_spaces(`${toml_header}
            ${DEFAULT_LIBRARY}.files = [
              'file',
            ]
            `));
        });

        it("should map the work library and empty names to the default library", async () => {
            for (const [name, logical_name] of [["file_work", "work"], ["file_empty", ""], ["file_upper", "WORK"]]) {
                await project_manager.add_file(<t_file>{
                    name: name,
                    is_include_file: false,
                    include_path: "",
                    logical_name: logical_name,
                    is_manual: true,
                    file_type: LANGUAGE.VHDL,
                    file_version: VHDL_LANG_VERSION.v2000,
                });
            }

            expect(remove_spaces(project_manager.get_toml())).toEqual(remove_spaces(`${toml_header}
            ${DEFAULT_LIBRARY}.files = [
              'file_work',
              'file_empty',
              'file_upper',
            ]
            `));
        });

        it("should handled a project with multiple files in same library", async () => {
            await project_manager.add_file(<t_file>{
                name: "file1",
                is_include_file: false,
                include_path: "",
                logical_name: "lib1",
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2000,
            });
            await project_manager.add_file(<t_file>{
                name: "file2",
                is_include_file: false,
                include_path: "",
                logical_name: "lib1",
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2000,
            });

            expect(remove_spaces(project_manager.get_toml())).toEqual(remove_spaces(`${toml_header}
            lib1.files = [
              'file1',
              'file2',
            ]
            `));
        });

        it("should merge files with same name in same library", async () => {
            await project_manager.add_file(<t_file>{
                name: "file",
                is_include_file: false,
                include_path: "",
                logical_name: "lib1",
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2000,
            });
            await project_manager.add_file(<t_file>{
                name: "file",
                is_include_file: false,
                include_path: "",
                logical_name: "lib1",
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2000,
            });
            await project_manager.add_file(<t_file>{
                name: "file",
                is_include_file: false,
                include_path: "",
                logical_name: "",
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2000,
            });

            expect(remove_spaces(project_manager.get_toml())).toEqual(remove_spaces(`${toml_header}
            lib1.files = [
              'file',
            ]
            ${DEFAULT_LIBRARY}.files = [
                'file',
            ]
            `));
        });


    });

    describe('save_toml', () => {
        const HEADER = 'standard="2008"preferred_case="lower"';
        const unisim = { name: "UNISIM", path: "/opt/unisims/*.vhd" };
        let folder: string;

        beforeEach(() => {
            folder = fs.mkdtempSync(paht_lib.join(os.tmpdir(), "teroshdl-toml-"));
        });

        afterEach(() => {
            fs.rmSync(folder, { recursive: true, force: true });
        });

        async function add_vhdl_file(name: string, logical_name: string) {
            await project_manager.add_file(<t_file>{
                name: name, is_include_file: false, include_path: "", logical_name: logical_name,
                is_manual: true, file_type: LANGUAGE.VHDL, file_version: VHDL_LANG_VERSION.v2008,
            });
        }

        function save(ignoreVunit = false, vunitPath = "", libraries: { name: string, path: string }[] = []): string {
            const output_path = paht_lib.join(folder, "vhdl_ls.toml");
            project_manager.save_toml(output_path, "2008", ignoreVunit, vunitPath, libraries);
            return fs.readFileSync(output_path, "utf-8").replace(/\s/g, "");
        }

        it("should save only the project libraries by default", async () => {
            await add_vhdl_file("top.vhd", "");
            expect(save()).toBe(`${HEADER}[libraries]${DEFAULT_LIBRARY}.files=['top.vhd',]`);
        });

        it.each([
            [e_formatter_standalone_name_case.lowercase, "lower"],
            [e_formatter_standalone_name_case.uppercase, "upper"],
        ])("should save the case of the autocompletion: %s", (name_case, expected) => {
            const output_path = paht_lib.join(folder, "vhdl_ls.toml");
            project_manager.save_toml(output_path, "2008", false, "", [], name_case);
            const lines = fs.readFileSync(output_path, "utf-8").split("\n");
            // It has to be before the first table
            expect(lines.indexOf(`preferred_case = "${expected}"`)).toBe(1);
            expect(lines.indexOf("[libraries]")).toBeGreaterThan(1);
        });

        it("should add the external libraries as third party", async () => {
            await add_vhdl_file("top.vhd", "lib");
            const toml = save(false, "", [unisim, { name: "other", path: "/other/a.vhd" }]);
            expect(toml).toBe(`${HEADER}[libraries]lib.files=['top.vhd',]`
                + `UNISIM.files=['/opt/unisims/*.vhd',]UNISIM.is_third_party=true`
                + `other.files=['/other/a.vhd',]other.is_third_party=true`);
        });

        it("should save the external libraries of a project without files", () => {
            expect(save(false, "", [unisim])).toContain("UNISIM.is_third_party=true");
        });

        it("should join the rows with the same library, also with different case", () => {
            const toml = save(false, "", [unisim, { name: "unisim", path: "/opt/more.vhd" }, unisim]);
            expect(toml).toContain("UNISIM.files=['/opt/unisims/*.vhd','/opt/more.vhd',]");
            expect(toml.match(/\.files=/g)).toHaveLength(1);
        });

        it("should join an external library with the one of the project", async () => {
            await add_vhdl_file("vcomp.vhd", "unisim");
            const toml = save(false, "", [unisim]);
            expect(toml).toContain("unisim.files=['vcomp.vhd','/opt/unisims/*.vhd',]unisim.is_third_party=true");
            expect(toml.match(/\.files=/g)).toHaveLength(1);
        });

        it("should ignore the incomplete rows and trim the values", () => {
            const toml = save(false, "", [
                { name: "", path: "/a.vhd" }, { name: "lib", path: "  " }, { name: " UNISIM ", path: " /b.vhd " }
            ]);
            expect(toml).toBe(`${HEADER}[libraries]UNISIM.files=['/b.vhd',]UNISIM.is_third_party=true`);
        });

        it.each([true, false])("should define vunit_lib only once (ignoreVunit: %s)", async (ignoreVunit) => {
            await add_vhdl_file("run_pkg.vhd", "vunit_lib");
            const toml = save(ignoreVunit, "/vunit/**/*.vhd");
            expect(toml).toContain("vunit_lib.files=['run_pkg.vhd','/vunit/**/*.vhd',]");
            expect(toml.match(/vunit_lib\.files=/g)).toHaveLength(1);
            expect(toml.includes("vunit_lib.is_third_party=true")).toBe(ignoreVunit);
        });

        it("should ignore the VUnit library that comes from the project", async () => {
            await add_vhdl_file("run_pkg.vhd", "vunit_lib");
            expect(save(true)).toContain("vunit_lib.is_third_party=true");
        });

        it.each(["std", "STD", "ieee", "IEEE"])("should never define the library %s", async (name) => {
            await add_vhdl_file("standard.vhd", name);
            await add_vhdl_file("top.vhd", "lib");
            expect(save(false, "", [{ name: name, path: "/standard.vhd" }]))
                .toBe(`${HEADER}[libraries]lib.files=['top.vhd',]`);
        });

        it("should quote the names and paths with special characters", async () => {
            await add_vhdl_file("it's.vhd", "my.lib");
            const toml = save(false, "", [{ name: "win", path: "C:\\Xilinx\\*.vhd" }]);
            expect(toml).toContain(`'my.lib'.files=["it's.vhd",]`);
            expect(toml).toContain("win.files=['C:\\Xilinx\\*.vhd',]");
        });
    });

    // Additional comprehensive tests for project_manager
    
    describe('Project Configuration Tests', () => {
        test('get_diff_config should return project-specific config', () => {
            GlobalConfigManager.newInstance("");
            
            const new_config = get_default_config();
            new_config.tools.ghdl.installation_path = "custom_ghdl_path";
            
            project_manager.set_config(new_config);
            
            const diff_config = project_manager.get_diff_config();
            expect(diff_config.tools.ghdl.installation_path).toBe("custom_ghdl_path");
        });

        test('projectDiskPath setter and getter', () => {
            const test_path = "/test/project/path";
            project_manager.projectDiskPath = test_path;
            expect(project_manager.projectDiskPath).toBe(test_path);
        });

        test('getProjectType should return GENERIC by default', () => {
            expect(project_manager.getProjectType()).toBe("genericProject");
        });
    });

    describe('File Management Extended Tests', () => {
        test('clearFiles should remove all files', () => {
            const file_0: t_file = {
                name: 'file_0',
                is_include_file: false,
                include_path: '',
                logical_name: 'logical_0',
                is_manual: false,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            };

            project_manager.add_file(file_0);
            expect(project_manager.get_file().length).toBe(1);

            project_manager.clearFiles();
            expect(project_manager.get_file().length).toBe(0);
        });

        test('add_logical should add a logical library', () => {
            const logical_name = "test_library";
            const result = project_manager.add_logical(logical_name);
            expect(result.successful).toBe(true);
        });

        test('delete_file_by_logical_name should remove files by logical name', async () => {
            const file_0: t_file = {
                name: 'file_0',
                is_include_file: false,
                include_path: '',
                logical_name: 'test_logical',
                is_manual: false,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            };

            const file_1: t_file = {
                name: 'file_1',
                is_include_file: false,
                include_path: '',
                logical_name: 'other_logical',
                is_manual: false,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            };

            project_manager.add_file(file_0);
            project_manager.add_file(file_1);
            expect(project_manager.get_file().length).toBe(2);

            await project_manager.delete_file_by_logical_name('test_logical');
            expect(project_manager.get_file().length).toBe(1);
            expect(project_manager.get_file()[0].name).toBe('file_1');
        });
    });

    describe('Project Definition and Utilities', () => {
        test('get_edam_json should return valid EDAM JSON structure', () => {
            GlobalConfigManager.newInstance("");
            
            const file_0: t_file = {
                name: 'test_file.vhd',
                is_include_file: false,
                include_path: '',
                logical_name: 'work',
                is_manual: true,
                file_type: LANGUAGE.VHDL,
                file_version: VHDL_LANG_VERSION.v2008,
                source_type: e_source_type.NONE,
            };

            project_manager.add_file(file_0);
            project_manager.add_toplevel_path('test_file.vhd');

            const edam_json = project_manager.get_edam_json();
            
            expect(edam_json.name).toBe(DEFAULT_NAME);
            expect(edam_json.files).toBeDefined();
            expect(edam_json.files.length).toBe(1);
            expect(edam_json.files[0].name).toBe('test_file.vhd');
            expect(edam_json.toplevel).toBe('test_file.vhd');
        });

        test('get_edam_yaml should return valid YAML string', () => {
            GlobalConfigManager.newInstance("");
            
            const yaml_content = project_manager.get_edam_yaml();
            expect(typeof yaml_content).toBe('string');
            expect(yaml_content).toContain('name:');
            expect(yaml_content).toContain(DEFAULT_NAME);
        });

        test('getRunTitle should return appropriate title based on tool', () => {
            GlobalConfigManager.newInstance("");
            
            const title = project_manager.getRunTitle();
            expect(typeof title).toBe('string');
            expect(title.length).toBeGreaterThan(0);
        });
    });

    describe('Task and State Management', () => {
        test('taskStateManager setter and getter', () => {
            const mockTaskStateManager = {
                getTaskState: jest.fn(),
                getTaskList: jest.fn().mockReturnValue([]),
                getCurrentTask: jest.fn(),
                setCurrentTask: jest.fn(),
            };

            project_manager.taskStateManager = mockTaskStateManager as any;
            expect(project_manager.taskStateManager).toBe(mockTaskStateManager);
        });

        test('getTaskStatus should return task information', () => {
            const taskStatus = project_manager.getTaskStatus();
            expect(taskStatus).toHaveProperty('taskList');
            expect(taskStatus).toHaveProperty('currentTask');
            expect(Array.isArray(taskStatus.taskList)).toBe(true);
        });

        test('get_test_list should return empty array by default', async () => {
            const testList = await project_manager.get_test_list();
            expect(Array.isArray(testList)).toBe(true);
        });

        test('getIpCatalog should return empty array by default', async () => {
            const ipCatalog = await project_manager.getIpCatalog();
            expect(Array.isArray(ipCatalog)).toBe(true);
            expect(ipCatalog.length).toBe(0);
        });
    });

    describe('Advanced File Operations', () => {
        test('get_toml with complex project structure', async () => {
            const files: t_file[] = [
                {
                    name: 'file1.vhd',
                    is_include_file: false,
                    include_path: '',
                    logical_name: 'lib1',
                    is_manual: true,
                    file_type: LANGUAGE.VHDL,
                    file_version: VHDL_LANG_VERSION.v2008,
                    source_type: e_source_type.NONE,
                },
                {
                    name: 'file2.vhd',
                    is_include_file: false,
                    include_path: '',
                    logical_name: 'lib2',
                    is_manual: true,
                    file_type: LANGUAGE.VHDL,
                    file_version: VHDL_LANG_VERSION.v2008,
                    source_type: e_source_type.NONE,
                },
                {
                    name: 'file3.v',
                    is_include_file: false,
                    include_path: '',
                    logical_name: 'lib1',
                    is_manual: true,
                    file_type: LANGUAGE.VERILOG,
                    file_version: VERILOG_LANG_VERSION.v2005,
                    source_type: e_source_type.NONE,
                }
            ];

            for (const file of files) {
                await project_manager.add_file(file);
            }

            const toml_content = project_manager.get_toml();
            expect(toml_content).toContain('[libraries]');
            expect(toml_content).toContain('lib1.files');
            expect(toml_content).toContain('lib2.files');
        });

        test('save_edam_yaml should not throw errors', () => {
            GlobalConfigManager.newInstance("");
            const tempPath = '/tmp/test_edam.yaml';
            
            expect(() => {
                project_manager.save_edam_yaml(tempPath);
            }).not.toThrow();
        });
    });

    describe('Error Handling and Edge Cases', () => {
        test('delete_file with non-existent file should handle gracefully', async () => {
            const result = await project_manager.delete_file('non_existent_file.vhd', 'work');
            expect(result.successful).toBe(false);
        });

        test('delete_toplevel_path with non-existent path should handle gracefully', () => {
            const result = project_manager.delete_toplevel_path('non_existent_path');
            expect(result.successful).toBe(false);
        });

        test('check_if_file_in_project with empty project', () => {
            const result = project_manager.check_if_file_in_project('any_file', 'any_logical');
            expect(result).toBe(false);
        });

        test('check_if_path_in_project with empty project', () => {
            const result = project_manager.check_if_path_in_project('any_path');
            expect(result).toBe(false);
        });
    });

    describe('Timing and Terminal Commands', () => {
        test('getTimingReport should return empty array by default', async () => {
            const timingReport = await project_manager.getTimingReport(10, 'setup' as any);
            expect(Array.isArray(timingReport)).toBe(true);
            expect(timingReport.length).toBe(0);
        });

        test('getTerminalCommand should return undefined by default', () => {
            const terminalCommand = project_manager.getTerminalCommand('bash');
            expect(terminalCommand).toBeUndefined();
        });

        test('getArtifact should return empty object by default', async () => {
            const artifact = await project_manager.getArtifact('SYNTHESIS' as any, 'REPORT' as any);
            expect(typeof artifact).toBe('object');
        });
    });

});