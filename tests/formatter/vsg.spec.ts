// Copyright 2026
// Carlos Alberto Ruiz Naranjo [carlosruiznaranjo@gmail.com]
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

import * as fs from 'fs';
import * as os from 'os';
import * as path_lib from 'path';
import { Vsg } from '../../src/colibri/formatter/vsg';

const CODE = 'entity e is end;\n';
const REPORT = 'Phase 1 of 7... Reporting\nTotal Violations:    1';

// The formatter is executed with bash, a script is used in place of the real vsg
(process.platform === 'win32' ? describe.skip : describe)('VSG formatter', () => {
    let folder: string;

    beforeEach(() => {
        folder = fs.mkdtempSync(path_lib.join(os.tmpdir(), 'teroshdl-vsg-'));
    });

    afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

    async function format(script: string) {
        // eslint-disable-next-line no-template-curly-in-string
        fs.writeFileSync(path_lib.join(folder, 'vsg'), '#!/bin/bash\nFILE="${@: -1}"\n' + script, { mode: 0o755 });
        const config = { installation_path: folder, style_config: '', core_number: 1, aditional_arguments: '' };
        return new Vsg().format_from_code(CODE, config, '');
    }

    it('formats the code when all the violations are fixed', async () => {
        const result = await format('echo "-- fixed" >> "$FILE"\nexit 0\n');
        expect(result.successful).toBe(true);
        expect(result.code_formatted).toBe(`${CODE}-- fixed\n`);
    });

    it('keeps the fixes when some violations need the user', async () => {
        const result = await format(`echo "-- fixed" >> "$FILE"\necho "${REPORT}"\nexit 1\n`);
        expect(result.successful).toBe(true);
        expect(result.code_formatted).toBe(`${CODE}-- fixed\n`);
    });

    it('does not fail when there is nothing that VSG can fix', async () => {
        const result = await format(`echo "${REPORT}"\nexit 1\n`);
        expect(result.successful).toBe(true);
        expect(result.code_formatted).toBe(CODE);
    });

    it('fails with a wrong configuration', async () => {
        const result = await format('echo "ERROR: Invalid configuration file: bad.yaml"\nexit 1\n');
        expect(result.successful).toBe(false);
        expect(result.message).toContain('Invalid configuration file');
    });

    it('fails with a syntax error', async () => {
        const result = await format('echo "Error while processing a.vhd: Unexpected token" >&2\nexit 1\n');
        expect(result.successful).toBe(false);
        expect(result.message).toContain('syntax error');
    });

    it('fails when vsg is not installed', async () => {
        const config = { installation_path: '/nope', style_config: '', core_number: 1, aditional_arguments: '' };
        expect((await new Vsg().format_from_code(CODE, config, '')).successful).toBe(false);
    });
});
