import { ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
    e_tools_nextpnr_target_family,
    e_tools_yosys_synthesis_target,
    get_default_config
} from '../../../../src/colibri/config/config_declaration';
import { LoggerBase } from '../../../../src/colibri/logger/logger';
import { p_result } from '../../../../src/colibri/process/common';
import { t_project_definition } from '../../../../src/colibri/project_manager/project_definition';
import * as commandBuilder from '../../../../src/colibri/project_manager/tool/nextpnr/commandBuilder';
import * as executor from '../../../../src/colibri/project_manager/tool/nextpnr/executor';
import * as nextpnrUtils from '../../../../src/colibri/project_manager/tool/nextpnr/utils';
import {
    runNextpnrGui,
    runNextpnrPack,
    runNextpnrPnR,
    runNextpnrReport
} from '../../../../src/colibri/project_manager/tool/nextpnr/tasks';

describe('nextpnr tasks', () => {
    let tempDirectory: string;
    let project: t_project_definition;
    let callback: jest.Mock;
    let childProcess: ChildProcess;
    let logger: LoggerBase;

    beforeEach(() => {
        tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'teroshdl-nextpnr-tasks-'));
        const config = get_default_config();
        config.tools.nextpnr.target_family = e_tools_nextpnr_target_family.ice40;
        config.tools.yosys.synthesis_target = e_tools_yosys_synthesis_target.ice40;
        config.tools.yosys.ice40_output_json = 'synthesis/netlist.json';
        fs.mkdirSync(path.join(tempDirectory, 'synthesis'));
        fs.writeFileSync(path.join(tempDirectory, 'synthesis/netlist.json'), '{"modules":{}}');

        project = {
            project_disk_path: tempDirectory,
            config
        } as t_project_definition;
        callback = jest.fn();
        childProcess = { pid: 4242 } as ChildProcess;
        logger = { appendLine: jest.fn() } as unknown as LoggerBase;

        jest.spyOn(commandBuilder, 'buildNextpnrArgs').mockReturnValue(['--json', 'input.json', '--asc', 'out.asc']);
        jest.spyOn(executor, 'executeCommand').mockReturnValue(childProcess);
        jest.spyOn(executor, 'executeBinary').mockReturnValue(childProcess);
    });

    afterEach(() => {
        jest.restoreAllMocks();
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    });

    it('resolves configured Yosys JSON relative to project, builds P&R args and executes', () => {
        const result = runNextpnrPnR(project, logger, callback);
        const jsonPath = path.join(tempDirectory, 'synthesis/netlist.json');
        const outputPath = path.join(tempDirectory, 'nextpnr_out.asc');

        expect(nextpnrUtils.validateJsonFile(jsonPath)).toEqual({ valid: true });
        expect(commandBuilder.buildNextpnrArgs).toHaveBeenCalledWith(
            project.config.tools.nextpnr,
            jsonPath,
            outputPath,
            { reportFile: 'nextpnr_report.json' }
        );
        expect(executor.executeCommand).toHaveBeenCalledWith(
            project.config.tools.nextpnr,
            ['--json', 'input.json', '--asc', 'out.asc'],
            tempDirectory,
            callback,
            logger
        );
        expect(result).toBe(childProcess);
    });

    it('reports a missing Yosys JSON output with an instruction to run synthesis', (done) => {
        project.config.tools.yosys.ice40_output_json = 'missing.json';
        const result = runNextpnrPnR(project, logger, (processResult: p_result) => {
            expect(processResult.successful).toBe(false);
            expect(processResult.return_value).toBe(1);
            expect(processResult.command).toBe('nextpnr P&R');
            expect(processResult.stderr).toContain('run Yosys synthesis before nextpnr');
            expect(logger.appendLine).toHaveBeenCalledWith(`[nextpnr] Error: ${processResult.stderr}`);
            expect(executor.executeCommand).not.toHaveBeenCalled();
            done();
        });

        expect(result).toEqual({});
    });

    it('reports an unset Yosys JSON output path without inventing one', (done) => {
        project.config.tools.yosys.ice40_output_json = '';

        runNextpnrPnR(project, logger, (processResult: p_result) => {
            expect(processResult.successful).toBe(false);
            expect(processResult.return_value).toBe(1);
            expect(processResult.command).toBe('nextpnr P&R');
            expect(processResult.stderr).toContain('ice40_output_json');
            expect(processResult.stderr).toContain('run Yosys synthesis before nextpnr');
            expect(executor.executeCommand).not.toHaveBeenCalled();
            done();
        });
    });

    it('reports a mismatch between Yosys synthesis target and nextpnr family', (done) => {
        project.config.tools.nextpnr.target_family = e_tools_nextpnr_target_family.ecp5;

        runNextpnrPnR(project, logger, (processResult: p_result) => {
            expect(processResult.successful).toBe(false);
            expect(processResult.return_value).toBe(1);
            expect(processResult.command).toBe('nextpnr P&R');
            expect(processResult.stderr).toContain('does not match');
            expect(executor.executeCommand).not.toHaveBeenCalled();
            done();
        });
    });

    it('requires json_file when the target family is generic', (done) => {
        project.config.tools.nextpnr.target_family = e_tools_nextpnr_target_family.generic;
        project.config.tools.nextpnr.json_file = '';
        project.config.tools.nextpnr.generic_arch_script = 'generic_arch.py';

        runNextpnrPnR(project, logger, (processResult: p_result) => {
            expect(processResult.successful).toBe(false);
            expect(processResult.return_value).toBe(1);
            expect(processResult.command).toBe('nextpnr P&R');
            expect(processResult.stderr).toContain('json_file is required for the generic target family.');
            expect(executor.executeCommand).not.toHaveBeenCalled();
            done();
        });
    });

    it('uses an explicit nextpnr json_file for ice40 without requiring Yosys family match', () => {
        const explicitJsonRelativePath = 'manual/custom_input.json';
        const explicitJsonAbsolutePath = path.join(tempDirectory, explicitJsonRelativePath);
        fs.mkdirSync(path.dirname(explicitJsonAbsolutePath), { recursive: true });
        fs.writeFileSync(explicitJsonAbsolutePath, '{"modules":{}}');

        project.config.tools.nextpnr.target_family = e_tools_nextpnr_target_family.ice40;
        project.config.tools.nextpnr.json_file = explicitJsonRelativePath;
        project.config.tools.yosys.synthesis_target = e_tools_yosys_synthesis_target.ecp5;
        project.config.tools.yosys.ecp5_output_json = '';

        runNextpnrPnR(project, logger, callback);

        expect(commandBuilder.buildNextpnrArgs).toHaveBeenCalledWith(
            project.config.tools.nextpnr,
            explicitJsonAbsolutePath,
            path.join(tempDirectory, 'nextpnr_out.asc'),
            { reportFile: 'nextpnr_report.json' }
        );
        expect(executor.executeCommand).toHaveBeenCalled();
    });

    it('rejects malformed Yosys JSON before starting nextpnr', (done) => {
        const jsonPath = path.join(tempDirectory, 'synthesis/netlist.json');
        fs.writeFileSync(jsonPath, '{invalid json}');

        runNextpnrPnR(project, logger, (processResult: p_result) => {
            expect(processResult.successful).toBe(false);
            expect(processResult.return_value).toBe(1);
            expect(processResult.command).toBe('nextpnr P&R');
            expect(processResult.stderr).toContain('invalid JSON');
            expect(processResult.stderr).toContain('run Yosys synthesis before nextpnr');
            expect(executor.executeCommand).not.toHaveBeenCalled();
            done();
        });
    });

    it('returns a failed result when nextpnr binary resolution fails with configured installation_path', (done) => {
        project.config.tools.nextpnr.installation_path = '/missing/nextpnr';
        jest.mocked(executor.executeCommand).mockImplementation(() => {
            throw new Error('nextpnr-ice40 not found in /missing/nextpnr');
        });

        const result = runNextpnrPnR(project, logger, (processResult: p_result) => {
            expect(processResult.successful).toBe(false);
            expect(processResult.return_value).toBe(1);
            expect(processResult.command).toBe('nextpnr P&R');
            expect(processResult.stderr).toContain('nextpnr-ice40 not found in /missing/nextpnr');
            expect(logger.appendLine).toHaveBeenCalledWith(
                '[nextpnr] Error: nextpnr-ice40 not found in /missing/nextpnr'
            );
            done();
        });

        expect(result).toEqual({});
    });

    it('requests GUI mode without report generation when the GUI task is run', () => {
        const result = runNextpnrGui(project, logger, callback);
        const outputPath = path.join(tempDirectory, 'nextpnr_out.asc');

        expect(commandBuilder.buildNextpnrArgs).toHaveBeenCalledWith(
            project.config.tools.nextpnr,
            path.join(tempDirectory, 'synthesis/netlist.json'),
            outputPath,
            { gui: true }
        );
        expect(logger.appendLine).toHaveBeenCalledWith(
            '[nextpnr] GUI opened with the synthesized netlist. ' +
            'Use Pack, Place and Route in the GUI toolbar to view placement and routing.'
        );
        expect(result).toBe(childProcess);
    });

    [
        'GUI support not enabled in this build',
        "unrecognised option '--gui'",
        "the option '--gui' is unrecognised"
    ].forEach((stderr) => it(`reports a clear message when the nextpnr binary has no Qt GUI support (${stderr})`, () => {
        const processResult: p_result = {
            command: 'nextpnr-ice40',
            stdout: '',
            stderr,
            return_value: 1,
            successful: false
        };
        jest.mocked(executor.executeCommand).mockImplementation(
            (_config, _args, _cwd, executeCallback) => {
                executeCallback(processResult);
                return childProcess;
            }
        );

        runNextpnrGui(project, logger, callback);

        expect(callback).toHaveBeenCalledWith({
            ...processResult,
            stderr: 'This nextpnr binary has no GUI (Qt) support.'
        });
        expect(logger.appendLine).toHaveBeenCalledWith(
            '[nextpnr] Error: This nextpnr binary has no GUI (Qt) support.'
        );
    }));

    it('uses the CST file of the project sources for Gowin when cst_file is empty', () => {
        const cstFile = path.join(tempDirectory, 'board.cst');
        fs.writeFileSync(cstFile, '');
        project.file_manager = { get: () => [{ name: '/src/top.v' }, { name: cstFile }] } as any;
        project.config.tools.nextpnr.target_family = e_tools_nextpnr_target_family.gowin;
        project.config.tools.yosys.synthesis_target = e_tools_yosys_synthesis_target.gowin;
        project.config.tools.yosys.gowin_output_json = 'synthesis/netlist.json';

        runNextpnrPnR(project, logger, callback);

        expect(commandBuilder.buildNextpnrArgs).toHaveBeenCalledWith(
            expect.objectContaining({ cst_file: cstFile }),
            path.join(tempDirectory, 'synthesis/netlist.json'),
            path.join(tempDirectory, 'nextpnr_out.json'),
            { reportFile: 'nextpnr_report.json' }
        );
    });

    describe('runNextpnrPack', () => {
        it('reports a missing place-and-route output before invoking packer', (done) => {
            runNextpnrPack(project, logger, (processResult: p_result) => {
                expect(processResult.successful).toBe(false);
                expect(processResult.return_value).toBe(1);
                expect(processResult.command).toBe('nextpnr pack');
                expect(processResult.stderr).toContain('Place & Route output not found');
                expect(processResult.stderr).toContain('Run Place & Route first');
                expect(executor.executeBinary).not.toHaveBeenCalled();
                done();
            });
        });

        [
            {
                family: e_tools_nextpnr_target_family.ice40,
                input: 'nextpnr_out.asc',
                output: 'nextpnr_out.bin',
                args: ['nextpnr_out.asc', 'nextpnr_out.bin'],
                binary: 'icepack'
            },
            {
                family: e_tools_nextpnr_target_family.ecp5,
                input: 'nextpnr_out.config',
                output: 'nextpnr_out.bit',
                args: ['--input', 'nextpnr_out.config', '--bit', 'nextpnr_out.bit'],
                binary: 'ecppack'
            },
            {
                family: e_tools_nextpnr_target_family.gowin,
                input: 'nextpnr_out.json',
                output: 'nextpnr_out.fs',
                args: ['-d', 'GW1N-9C', '-o', 'nextpnr_out.fs', 'nextpnr_out.json'],
                binary: 'gowin_pack'
            }
        ].forEach(({ family, input, output, args, binary }) => {
            it(`runs packer for ${family} with expected arguments`, () => {
                project.config.tools.nextpnr.target_family = family;
                project.config.tools.nextpnr.gowin_family = 'GW1N-9C';
                const inputPath = path.join(tempDirectory, input);
                const outputPath = path.join(tempDirectory, output);
                fs.writeFileSync(inputPath, 'content');

                jest.spyOn(commandBuilder, 'buildPackArgs').mockReturnValue(args);
                jest.spyOn(executor, 'getPackerBinary').mockReturnValue(binary);

                const result = runNextpnrPack(project, logger, callback);

                expect(commandBuilder.buildPackArgs).toHaveBeenCalledWith(family, inputPath, outputPath, 'GW1N-9C');
                expect(executor.getPackerBinary).toHaveBeenCalledWith(project.config.tools.nextpnr);
                expect(executor.executeBinary).toHaveBeenCalledWith(
                    binary,
                    args,
                    tempDirectory,
                    expect.any(Function),
                    logger
                );
                expect(result).toBe(childProcess);
            });
        });

        it('returns a failed result when packer binary resolution fails with configured directory', (done) => {
            project.config.tools.nextpnr.target_family = e_tools_nextpnr_target_family.ice40;
            const inputPath = path.join(tempDirectory, 'nextpnr_out.asc');
            fs.writeFileSync(inputPath, 'content');

            jest.spyOn(executor, 'getPackerBinary').mockImplementation(() => {
                throw new Error('icepack not found in /missing/packers');
            });

            const result = runNextpnrPack(project, logger, (processResult: p_result) => {
                expect(processResult.successful).toBe(false);
                expect(processResult.return_value).toBe(1);
                expect(processResult.command).toBe('nextpnr pack');
                expect(processResult.stderr).toContain('icepack not found in /missing/packers');
                expect(logger.appendLine).toHaveBeenCalledWith(
                    '[nextpnr] Error: icepack not found in /missing/packers'
                );
                done();
            });

            expect(result).toEqual({});
            expect(executor.executeBinary).not.toHaveBeenCalled();
        });
    });

    describe('runNextpnrReport', () => {
        it('returns report JSON even when fmax is absent (e.g. combinational design)', (done) => {
            const report = JSON.stringify({ utilization: { LUT4: { used: 1, available: 2 } } });
            fs.writeFileSync(path.join(tempDirectory, 'nextpnr_report.json'), report);

            const result = runNextpnrReport(project, logger, (processResult: p_result) => {
                expect(processResult).toMatchObject({
                    command: 'nextpnr report',
                    stdout: report,
                    stderr: '',
                    return_value: 0,
                    successful: true
                });
                done();
            });

            expect(result).toEqual({});
        });

        it('fails with a clear message when report JSON is invalid', (done) => {
            fs.writeFileSync(path.join(tempDirectory, 'nextpnr_report.json'), '{invalid json}');

            const result = runNextpnrReport(project, logger, (processResult: p_result) => {
                expect(processResult.successful).toBe(false);
                expect(processResult.return_value).toBe(1);
                expect(processResult.command).toBe('nextpnr report');
                expect(processResult.stderr).toMatch(/JSON|token|property name|position/i);
                done();
            });

            expect(result).toEqual({});
        });
    });

    it('removes previous P&R outputs before executing nextpnr', () => {
        const outputFiles = [
            'nextpnr_out.asc',
            'nextpnr_out.config',
            'nextpnr_out.json',
            'nextpnr_out.bin',
            'nextpnr_out.bit',
            'nextpnr_report.json'
        ];

        outputFiles.forEach((file) => {
            fs.writeFileSync(path.join(tempDirectory, file), 'old output');
        });

        jest.mocked(executor.executeCommand).mockImplementation(() => {
            outputFiles.forEach((file) => {
                expect(fs.existsSync(path.join(tempDirectory, file))).toBe(false);
            });
            return childProcess;
        });

        runNextpnrPnR(project, logger, callback);

        expect(executor.executeCommand).toHaveBeenCalled();
    });

    it('does not allow packing stale output after P&R fails', (done) => {
        const oldOutput = path.join(tempDirectory, 'nextpnr_out.asc');
        fs.writeFileSync(oldOutput, 'old output');

        const failedResult: p_result = {
            command: 'nextpnr-ice40',
            stdout: '',
            stderr: 'Place & Route failed',
            return_value: 1,
            successful: false
        };

        jest.mocked(executor.executeCommand).mockImplementation(
            (_config, _args, _cwd, executeCallback) => {
                executeCallback(failedResult);
                return childProcess;
            }
        );

        runNextpnrPnR(project, logger, () => {
            expect(fs.existsSync(oldOutput)).toBe(false);
            
            runNextpnrPack(project, logger, (packResult: p_result) => {
                expect(packResult.successful).toBe(false);
                expect(packResult.stderr).toContain('Place & Route output not found');
                expect(executor.executeBinary).not.toHaveBeenCalled();
                done();
            });
        });
    });
});