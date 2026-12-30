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

import { Factory } from "../../src/colibri/parser/factory";
import { LANGUAGE } from "../../src/colibri/common/general";

let parser: any;

beforeAll(async () => {
    parser = await new Factory().get_parser(LANGUAGE.VHDL);
});

const get_descriptions = (list: any[]) => list.map(inst => [inst.info.name, inst.info.description.trim()]);

describe('VHDL declarations', () => {
    it('Comment of the last signal', async () => {
        const code = (comments: string) => `
entity last_signal is
end entity last_signal;
architecture test of last_signal is
    signal signal1 : std_logic; --! signal 1 comment
    signal signal2 : std_logic; --! signal 2 comment
${comments}
end architecture test;`;

        for (const comments of ['begin', 'begin\n    -- comment', '    -- comment\nbegin',
            'begin\n    --! my process\n    p: process(a) begin b <= a; end process;']) {
            const element = await parser.get_all(code(comments), '!');
            expect(get_descriptions(element.get_signal_array())).toEqual([
                ['signal1', 'signal 1 comment'], ['signal2', 'signal 2 comment']]);
            element.get_process_array().forEach((inst: any) => {
                expect(inst.info.description.trim()).toBe('my process');
            });
        }
    });

    it('Comment of the last constant of a package', async () => {
        const element = await parser.get_all(`
package pkg is
    constant A : integer := 1; --! first
    --! second
    constant B : integer := 2;
    constant C : integer := 3; --! third
    -- end of the package
end package pkg;`, '!');
        expect(get_descriptions(element.get_constant_array())).toEqual([['A', 'first'], ['B', 'second'], ['C', 'third']]);
    });
});
