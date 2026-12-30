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

import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path_lib from 'path';

const SCRIPT = path_lib.join(__dirname, '../../src/colibri/project_manager/tool/edalize/run_edalize.py');

// Writes the same kind of Makefile as the ghdl backend, edalize is not needed
const FAKE_EDALIZE = `
import os

class Backend:
    def __init__(self, edam, work_root):
        self.names = " ".join(f["name"] for f in edam["files"])
        self.work_root = work_root

    def configure(self):
        with open(os.path.join(self.work_root, "Makefile"), "w") as makefile:
            makefile.write(f"VHDL_SOURCES = {self.names}\\nall:\\n\\tghdl -i {self.names}\\n")

    def build(self):
        pass

    def run(self):
        pass

def get_edatool(name):
    return Backend
`;

(process.platform === 'win32' ? describe.skip : describe)('Makefile of edalize', () => {
    let folder: string;

    beforeEach(() => {
        folder = fs.mkdtempSync(path_lib.join(os.tmpdir(), 'teroshdl-edalize-'));
        fs.writeFileSync(path_lib.join(folder, 'edalize.py'), FAKE_EDALIZE);
    });

    afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

    function makefile_with(names: string[]): string {
        const edam = path_lib.join(folder, 'edam.json');
        const config = path_lib.join(folder, 'config.json');
        const working_directory = path_lib.join(folder, 'build');
        fs.writeFileSync(edam, JSON.stringify({
            files: names.map((name) => ({ name })), tool_options: { ghdl: { config: {} } }
        }));
        fs.writeFileSync(config, JSON.stringify({
            tool_name: 'ghdl', installation_path: '', make_installation_path: '', execution_mode: 'cmd',
            developer_mode: '', waveform_viewer: 'tool', working_directory
        }));
        const result = spawnSync('python3', [SCRIPT, edam, config],
            { encoding: 'utf8', env: { ...process.env, PYTHONPATH: folder } });
        expect(result.stderr).toBe('');
        expect(result.status).toBe(0);
        return fs.readFileSync(path_lib.join(working_directory, 'Makefile'), 'utf8');
    }

    it('does not change the paths without spaces', () => {
        expect(makefile_with(['/prj/a.vhd', '/prj/b.vhd'])).toBe(
            'VHDL_SOURCES = /prj/a.vhd /prj/b.vhd\nall:\n\tghdl -i /prj/a.vhd /prj/b.vhd\n');
    });

    it('escapes the paths with spaces for Make and for the shell', () => {
        expect(makefile_with(['/my prj/a.vhd', '/prj/b.vhd'])).toBe(
            'VHDL_SOURCES = /my\\ prj/a.vhd /prj/b.vhd\nall:\n\tghdl -i "/my prj/a.vhd" /prj/b.vhd\n');
    });

    it('supports a path that is the start of another one', () => {
        expect(makefile_with(['/my prj/a.vhd', '/my prj/a.vhdl'])).toBe(
            'VHDL_SOURCES = /my\\ prj/a.vhd /my\\ prj/a.vhdl\nall:\n' +
            '\tghdl -i "/my prj/a.vhd" "/my prj/a.vhdl"\n');
    });
});
