// Copyright 2026 Carlos Alberto Ruiz Naranjo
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

import { get_default_config, e_tools_vunit_runpy_mode, e_tools_vunit_simulator_name }
    from '../../../../src/colibri/config/config_declaration';
import { e_watcher_type } from '../../../../src/colibri/project_manager/common';
import { Vunit } from '../../../../src/colibri/project_manager/tool/vunit/vunit';
import * as python from '../../../../src/colibri/process/python';
import * as file_utils from '../../../../src/colibri/utils/file_utils';
import { Logger } from '../../../../src/colibri/logger/logger';

jest.mock('../../../../src/colibri/process/python');
jest.mock('../../../../src/colibri/project_manager/utils/utils', () => ({ get_edam_json: jest.fn(() => ({})) }));

const EXPORTED = JSON.stringify({ tests: [{ name: 'lib.tb.ok', location: { length: 1, offset: 2 } }] });
const RUNPY = '/prj/sim/run.py';
const vunit_watcher = { path: RUNPY, watcher_type: e_watcher_type.VUNIT };

function get_project(toplevel: string[], watchers: any[] = []): any {
    const empty = { get: () => [] };
    return {
        config: get_default_config(),
        toplevel_path_manager: { get: () => toplevel },
        watcher_manager: { get: () => watchers },
        file_manager: { ...empty, get_compile_order: () => [] },
    };
}

describe('VUnit', () => {
    const exec_list = python.exec_python_script as jest.Mock;
    const exec_run = python.exec_python_script_async as jest.Mock;
    let error: jest.SpyInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        error = jest.spyOn(Logger.logger, 'error').mockImplementation(() => undefined);
        exec_list.mockImplementation(async (_python: string, _script: string, args: string) => {
            file_utils.save_file_sync(args.replace('--export-json ', '').trim(), EXPORTED);
            return { successful: true };
        });
        exec_run.mockImplementation((_python, _script, _args, _simulator, _folder, callback) => {
            callback({ successful: true });
            return {};
        });
    });

    afterEach(() => error.mockRestore());

    function run(project: any): Promise<any> {
        return new Promise((resolve) => {
            const vunit = new Vunit();
            jest.spyOn(vunit as any, 'createWorkingDirectoryIfNotExists').mockImplementation(() => undefined);
            jest.spyOn(vunit as any, 'save_config_summary').mockImplementation(() => undefined);
            vunit.run(project, [{ name: 'lib.tb.ok' } as any], '/prj/build', resolve, () => undefined);
        });
    }

    it.each([
        ['the toplevel when it is a run.py', ['/prj/other/run.py'], [vunit_watcher], '/prj/other/run.py'],
        ['the VUnit watcher when the toplevel is a testbench', ['/prj/tb.vhd'], [vunit_watcher], RUNPY],
        ['the VUnit watcher when there is no toplevel', [], [vunit_watcher], RUNPY],
        ['only the VUnit watchers', ['/prj/tb.vhd'],
            [{ path: '/prj/files.csv', watcher_type: e_watcher_type.CSV }, vunit_watcher], RUNPY],
    ])('uses %s', async (_name, toplevel, watchers, expected) => {
        const project = get_project(toplevel, watchers);

        const tests = await new Vunit().get_test_list(project);
        expect(tests.map((test) => [test.name, test.filename])).toEqual([['lib.tb.ok', expected]]);
        expect(exec_list.mock.calls[0][1]).toBe(expected);

        await run(project);
        expect(exec_run.mock.calls[0][1]).toBe(expected);
        expect(exec_run.mock.calls[0][4]).toBe(file_utils.get_directory(expected));
        expect(error).not.toHaveBeenCalled();
    });

    it('does not execute a testbench with Python when there is no run.py', async () => {
        const project = get_project(['/prj/tb.vhd']);

        expect(await new Vunit().get_test_list(project)).toEqual([]);
        expect(await run(project)).toEqual([]);
        expect(exec_list).not.toHaveBeenCalled();
        expect(exec_run).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledTimes(2);
    });

    it('creates the run.py in the creation mode', async () => {
        const project = get_project(['/prj/tb.vhd'], [vunit_watcher]);
        project.config.tools.vunit.runpy_mode = e_tools_vunit_runpy_mode.creation;
        const vunit = new Vunit();
        jest.spyOn(vunit as any, 'create_runpy').mockReturnValue('/tmp/created.py');

        await vunit.get_test_list(project);
        expect(exec_list.mock.calls[0][1]).toBe('/tmp/created.py');
    });

    it('selects NVC as simulator', async () => {
        const project = get_project([RUNPY]);
        project.config.tools.vunit.simulator_name = e_tools_vunit_simulator_name.nvc;

        await new Vunit().get_test_list(project);
        expect(exec_list.mock.calls[0][3]).toContain('VUNIT_SIMULATOR=nvc');
    });
});
