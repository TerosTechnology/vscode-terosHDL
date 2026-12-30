import { OS, p_result } from '../../src/colibri/process/common';
import { Process } from '../../src/colibri/process/process';
import * as process_utils from '../../src/colibri/process/utils';
import { Vivado } from '../../src/colibri/linter/vivado';
import { checkBinary } from '../../src/colibri/toolChecker/utils';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const VERSION = 'vivado v2025.1 (64-bit)\nTool Version Limit: 2025.05';

function mockCommands(outputs: Record<string, Partial<p_result>>) {
    return jest.spyOn(Process.prototype, 'exec_wait').mockImplementation(async (command: string) => ({
        command,
        stdout: '',
        stderr: 'not recognized as an internal or external command',
        return_value: -1,
        successful: false,
        ...outputs[command]
    }));
}

describe('Tool checker', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('accepts a .bat tool in the configured folder on Windows', async () => {
        jest.spyOn(process_utils, 'get_os').mockReturnValue(OS.WINDOWS);
        const binary = `C:\\Vivado\\bin${path.sep}xvhdl`;
        mockCommands({ [`${binary} -version`]: { successful: true, stdout: 'Vivado Simulator v2025.1.0' } });

        const result = await new Vivado().checkLinterConfiguration('C:\\Vivado\\bin');
        expect(result.successfulFind).toBe(true);
        expect(result.successfulConfig).toBe(true);
    });

    test('accepts Vivado when it prints the version but exits with an error', async () => {
        jest.spyOn(process_utils, 'get_os').mockReturnValue(OS.WINDOWS);
        mockCommands({ 'vivado -version': { stdout: VERSION } });

        const result = await new Vivado().checkLinterConfiguration('');
        expect(result.successfulConfig).toBe(true);
    });

    test('reports Vivado as not found when no version is printed', async () => {
        jest.spyOn(process_utils, 'get_os').mockReturnValue(OS.WINDOWS);
        mockCommands({ 'vivado -version': { stdout: 'ERROR: vivado can not start' } });

        const result = await new Vivado().checkLinterConfiguration('');
        expect(result.successfulFind).toBe(false);
        expect(result.successfulConfig).toBe(false);
    });

    test('keeps the exit code check for the other tools', async () => {
        mockCommands({ 'ghdl --version': { stdout: VERSION } });

        const result = await checkBinary('ghdl', '', 'ghdl', ['--version']);
        expect(result.successfulFind).toBe(false);
    });

    test('does not quote a previous command added to the path', async () => {
        jest.spyOn(process_utils, 'get_os').mockReturnValue(OS.LINUX);
        const command = `source env.sh && /tools${path.sep}yosys --version`;
        mockCommands({ [command]: { successful: true } });

        const result = await checkBinary('yosys', 'source env.sh && /tools', 'yosys', ['--version']);
        expect(result.successfulConfig).toBe(true);
    });

    const testOnUnix = process.platform === 'win32' ? test.skip : test;
    testOnUnix('runs a binary in a folder with spaces', async () => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'teros tool '));
        try {
            fs.writeFileSync(path.join(folder, 'mytool'), '#!/bin/sh\necho 1.0\n', { mode: 0o755 });
            const result = await checkBinary('mytool', folder, 'mytool', ['--version']);
            expect(result.successfulConfig).toBe(true);
        } finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });
});
