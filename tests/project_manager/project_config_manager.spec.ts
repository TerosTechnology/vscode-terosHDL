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

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Project_manager } from "../../src/colibri/project_manager/project_manager";
import { GlobalConfigManager } from "../../src/colibri/config/config_manager";
import { e_tools_nextpnr_target_family, get_default_config } from "../../src/colibri/config/config_declaration";
import { ProjectEmitter } from "../../src/colibri/project_manager/projectEmitter";

describe('ProjectManager Configuration', () => {

    GlobalConfigManager.newInstance("");
    let projectManager: Project_manager;

    beforeEach(() => {
        GlobalConfigManager.getInstance().set_config(get_default_config()); // Restore default config before each test
        projectManager = new Project_manager("Project1", "", new ProjectEmitter(), undefined);
    });

    it('should initialize configuration with default config', () => {
        expect(projectManager.get_config()).toEqual(get_default_config());
    });

    it('should successfully overwrite a config value', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.general.general.pypath = "my/path";

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Expected merged config
        const expectedConfig = get_default_config();
        expectedConfig.general.general.pypath = originalConfig.general.general.pypath;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should successfully overwrite multiple values', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.general.general.pypath = "my/py/path";
        originalConfig.documentation.general.magic_config_path = "my/magic/path";

        // Set new config
        projectManager.set_config(originalConfig);

        // Expected merged config
        const expectedConfig = get_default_config();
        expectedConfig.general.general.pypath = originalConfig.general.general.pypath;
        expectedConfig.documentation.general.magic_config_path = originalConfig.documentation.general.magic_config_path;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should successfully overwrite a full config object', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.general.general = {
            pypath: "A",
            makepath: "B",
            go_to_definition_vhdl: true,
            go_to_definition_verilog: false,
            developer_mode: true,
        };

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Expected merged config
        const expectedConfig = get_default_config();
        expectedConfig.general.general = originalConfig.general.general;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should successfully overwrite a partial config object', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.general.general = {
            pypath: "AAAAAAAAAAAAAAAAAAAAAAAA",
            makepath: undefined as any,
            go_to_definition_vhdl: undefined as any,
            go_to_definition_verilog: undefined as any,
            developer_mode: true,
        };

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Expected merged config
        const expectedConfig = get_default_config();
        expectedConfig.general.general.pypath = originalConfig.general.general.pypath;
        expectedConfig.general.general.developer_mode = originalConfig.general.general.developer_mode;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should successfully overwrite an array', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.tools.ghdl.run_options = ["1", "2"];

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Expected merged config
        const expectedConfig = get_default_config();
        expectedConfig.tools.ghdl.run_options = originalConfig.tools.ghdl.run_options;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should successfully overwrite an array, not merging it with the one set in global', () => {
        // Change global value
        GlobalConfigManager.getInstance().get_config().tools.ghdl.run_options = [0, 1, 2];

        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.tools.ghdl.run_options = ["A", "B"];

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Expected merged config
        const expectedConfig = get_default_config();
        expectedConfig.tools.ghdl.run_options = originalConfig.tools.ghdl.run_options;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should successfully overwrite a value after being changed in global config', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.general.general.pypath = "my/path";

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Change global config
        GlobalConfigManager.getInstance().get_config().general.general.pypath = "another/different/path.py";

        // Expected merged config
        const expectedConfig = get_default_config();
        expectedConfig.general.general.pypath = originalConfig.general.general.pypath;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should not be lost after the global config is changed to project config, if project config is not set', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.general.general.pypath = "first/path";

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Change global config to same value
        GlobalConfigManager.getInstance().get_config().general.general.pypath = originalConfig.general.general.pypath;

        // Change global config to a different value
        GlobalConfigManager.getInstance().get_config().general.general.pypath = "second/path";

        // Project config is still the value specified for this project
        const expectedConfig = get_default_config();
        expectedConfig.general.general.pypath = originalConfig.general.general.pypath;
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should be lost after the global config is changed to project config, if project config is set', () => {
        // Change a value from default to a different one
        const originalConfig = projectManager.get_config();
        originalConfig.general.general.pypath = "first/path";

        // Set new config. Only one key has changed
        projectManager.set_config(originalConfig);

        // Change global config to same value
        GlobalConfigManager.getInstance().get_config().general.general.pypath = originalConfig.general.general.pypath;

        // Save project config again. It will only save the diff, so original change is lost.
        projectManager.set_config(originalConfig);

        // Change global config to a different value
        GlobalConfigManager.getInstance().get_config().general.general.pypath = "second/path";

        // Project config has now the new global value
        const expectedConfig = get_default_config();
        expectedConfig.general.general.pypath = "second/path";
        expect(projectManager.get_config()).toEqual(expectedConfig);
    });

    it('should use the global config for the options that a project file does not have', async () => {
        const globalConfig = get_default_config();
        globalConfig.tools.yosys.installation_path = "/my/tools";
        globalConfig.tools.nextpnr.seed = 7;
        GlobalConfigManager.getInstance().set_config(globalConfig);

        const buildBasePath = fs.mkdtempSync(path.join(os.tmpdir(), 'teroshdl-prj-'));
        try {
            const project = await Project_manager.fromJson({
                name: "partial",
                files: [],
                configuration: { tools: { nextpnr: { target_family: "gowin" } } }
            }, "", new ProjectEmitter(), buildBasePath);

            const expectedConfig = get_default_config();
            expectedConfig.tools.yosys.installation_path = "/my/tools";
            expectedConfig.tools.nextpnr.seed = 7;
            expectedConfig.tools.nextpnr.target_family = e_tools_nextpnr_target_family.gowin;
            expect(project.get_config()).toEqual(expectedConfig);
        } finally {
            fs.rmSync(buildBasePath, { recursive: true, force: true });
        }
    });

    it('should save and load configuration successfully', async () => {
        const buildDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'teroshdl-'));
        let newProjectManager: Project_manager | undefined;
        try {
            // Change a config value
            const originalConfig = projectManager.get_config();
            originalConfig.general.general.pypath = "my/path";
            projectManager.set_config(originalConfig);

            newProjectManager = await Project_manager.fromJson(
                projectManager.get_edam_json(),
                path.join(buildDirectory, 'project.json'),
                new ProjectEmitter(),
                buildDirectory
            );

            expect(newProjectManager.get_config()).toEqual(originalConfig);
        } finally {
            if (newProjectManager !== undefined) {
                await newProjectManager['watchers']['watcher_manager'].close();
            }
            await projectManager['watchers']['watcher_manager'].close();
            fs.rmSync(buildDirectory, { recursive: true, force: true });
        }
    });


    describe('table options', () => {
        const unisim = { name: "UNISIM", path: "/opt/unisim.vhd" };

        function config_with(libraries: { name: string, path: string }[]) {
            const config = get_default_config();
            config.linter.vhdlls.libraries = libraries;
            return config;
        }

        it('should not mark a table that is equal to the global one', async () => {
            GlobalConfigManager.getInstance().set_config(config_with([{ ...unisim }]));
            await projectManager.set_config(config_with([{ ...unisim }]));

            expect(projectManager.get_diff_config().linter.vhdlls.libraries).toBeUndefined();
            expect(projectManager.get_config().linter.vhdlls.libraries).toEqual([unisim]);
        });

        it('should use the table of the project instead of the global one', async () => {
            const other = { name: "other", path: "/other.vhd" };
            GlobalConfigManager.getInstance().set_config(config_with([unisim]));
            await projectManager.set_config(config_with([other]));

            expect(projectManager.get_diff_config().linter.vhdlls.libraries).toEqual([other]);
            expect(projectManager.get_config().linter.vhdlls.libraries).toEqual([other]);
        });

        it('should let a project remove the global libraries', async () => {
            GlobalConfigManager.getInstance().set_config(config_with([unisim]));
            await projectManager.set_config(config_with([]));

            expect(projectManager.get_config().linter.vhdlls.libraries).toEqual([]);
        });
    });
});
