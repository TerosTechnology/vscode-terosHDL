import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { executeCommandWait, getBinary } from '../../../../src/colibri/project_manager/tool/openfpgaloader/executor';

const isWindows = process.platform === 'win32';
const describeUnix = isWindows ? describe.skip : describe;

describeUnix('openfpgaloader executor', () => {
    let installDir: string;

    beforeEach(() => {
        installDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teroshdl-openfpgaloader-'));
    });

    afterEach(() => {
        fs.rmSync(installDir, { recursive: true, force: true });
    });

    function createFakeBinary(script: string) {
        const binary = path.join(installDir, 'openFPGALoader');
        fs.writeFileSync(binary, `#!/bin/sh\n${script}\n`);
        fs.chmodSync(binary, 0o755);
        return binary;
    }

    it('uses the binary from installation_path when it exists', () => {
        const binary = createFakeBinary('exit 0');
        expect(getBinary({ installation_path: installDir })).toBe(binary);
    });

    it('falls back to the binary in PATH', () => {
        expect(getBinary({ installation_path: '' })).toBe('openFPGALoader');
        expect(getBinary({ installation_path: installDir })).toBe('openFPGALoader');
    });

    it('passes the arguments without shell quoting', async () => {
        createFakeBinary('for arg in "$@"; do echo "[$arg]"; done');

        const result = await executeCommandWait(
            { installation_path: installDir },
            ['-b', 'arty', '/tmp/my design/it\'s.bit'],
            installDir
        );

        expect(result.successful).toBe(true);
        expect(result.stdout.split('\n')).toEqual([
            '[-b]',
            '[arty]',
            '[/tmp/my design/it\'s.bit]'
        ]);
    });

    it('returns stderr and a failed result when the tool exits with an error', async () => {
        createFakeBinary('echo "unable to open ftdi device" >&2; exit 1');

        const result = await executeCommandWait({ installation_path: installDir }, ['--detect'], installDir);

        expect(result.successful).toBe(false);
        expect(result.return_value).toBe(1);
        expect(result.stderr).toBe('unable to open ftdi device');
    });

    it('reports a timeout when the tool does not finish in time', async () => {
        createFakeBinary('sleep 5');

        const result = await executeCommandWait({ installation_path: installDir }, [], installDir, 0.2);

        expect(result.successful).toBe(false);
        expect(result.stderr).toBe('Timeout reached');
    });
});
