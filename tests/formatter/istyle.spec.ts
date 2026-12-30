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

import { hide_systemverilog, Istyle, restore_systemverilog } from '../../src/colibri/formatter/istyle';
import * as cfg from '../../src/colibri/config/config_declaration';

const { ansi, kr } = cfg.e_formatter_istyle_style;

async function format(code: string, style = ansi): Promise<string> {
    const result = await new Istyle().format_from_code(code, { style: style, indentation_size: 2 }, '');
    expect(result.successful).toBe(true);
    return result.code_formatted;
}

describe('iStyle with SystemVerilog', () => {
    it.each([ansi, kr])('does not split the scope operator: %s', async (style) => {
        const code = `import my_pkg::*;
module test
  import a_pkg::*, b_pkg::t_b;
  (input logic a, output my_pkg::t_x b);
  import c_pkg::*;
  my_pkg::t_state s, n;
  assign b = my_pkg::f(a) + $unit::X;
endmodule
`;
        expect(await format(code, style)).toBe(code);
    });

    it('indents the unique and priority cases', async () => {
        const code = `module test();
  always_comb
  begin
    unique case (var1)
      1:
      begin
        value= 1;
      end
      default:
      begin
        value = 0;
      end
    endcase
    priority casez (var1)
      1:
        value= 1;
    endcase
    unique0 case (var1)
      1:
        value= 1;
    endcase
    unique if (var1)
      value = 2;
    else
      value = 3;
  end
endmodule
`;
        expect(await format(code.replace(/^ +/gm, ''))).toBe(code);
        expect(await format(code)).toBe(code);
    });

    it.each([
        '// unique case (a) and a::b',
        '/* unique case\n a::* */',
        'x = "unique case a::b \\" c::*";',
        'unique_case = my_unique; if (a) b = 1;',
    ])('does not modify the comments and the strings: %s', (code) => {
        expect(hide_systemverilog(code)).toBe(code);
    });

    it.each([
        'import a::*;',
        'x = a::b::c;',
        'unique case (a)',
        'priority  casex(a)',
        'else unique if (a) b::c();',
        'unique0 if(a) x = 1; // unique if (a::b)',
    ])('restores the same code: %s', (code) => {
        const hidden = hide_systemverilog(code);
        expect(hidden).not.toBe(code);
        expect(restore_systemverilog(hidden).replace(/\s/g, '')).toBe(code.replace(/\s/g, ''));
    });

    it('does not hide anything if the marks are in the code', () => {
        const code = 'a$$b = c::d; unique case (a)';
        expect(hide_systemverilog(code)).toBe(code);
    });
});
