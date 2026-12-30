// Copyright 2023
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

import * as path_lib from 'path';
import { S3sv } from '../../src/colibri/formatter/s3sv';
import * as cfg from "../../src/colibri/config/config_declaration";
import { normalize_breakline_windows } from "../../src/colibri/utils/common_utils";
import { read_file_sync, save_file_sync,create_directory, remove_directory } from '../../src/colibri/utils/file_utils';

const C_OUTPUT_BASE_PATH = path_lib.join(__dirname, "out");
const C_EXPECTED_BASE_PATH = path_lib.join(__dirname, "helpers/expected");

function create_output() {
    remove_directory(C_OUTPUT_BASE_PATH);
    create_directory(C_OUTPUT_BASE_PATH, true);
    return C_OUTPUT_BASE_PATH;
}

describe('s3sv', () => {
    jest.setTimeout(1000000);

    beforeAll(() => {
        create_output();
    });

    it('format', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'sample.v');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_s3sv = {
            indentation_size: 4,
            use_tabs: false,
            one_bind_per_line: false,
            one_declaration_per_line: false
        };

        const formatter = new S3sv();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'sample.v');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'sample.v'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });

    // The formatter can only change the spaces: strings, words and operators must be the same
    function get_tokens(code: string): string[] {
        const code_without_comments = code.replace(/\/\/.*$/gm, ' ');
        return code_without_comments.match(/"[^"]*"|\w+|&&|\|\||\+\+|--|[^\s\w]/g) ?? [];
    }

    const BODY = '\n  import p3::*;\n  logic a;\n  assign a = clk;\nendmodule\n';
    const code_list: [string, string][] = [
        ['import and ports', `module m import p1::*; (input logic clk);${BODY}`],
        ['import and parameters', `module m import p1::*; #(parameter W = 8) (input logic clk);${BODY}`],
        ['import and parameters in several lines',
            `module m\n  import p1::*;\n#(\n  parameter W = 8,\n  parameter D = 2\n)\n(\n  input logic clk\n);${BODY}`],
        ['several imports', `module m\n  import p1::*;\n  import p2::t;\n#(parameter W = 8) (input logic clk);${BODY}`],
        ['import with a comment', `module m\n  import p1::*; // types\n#(parameter W = 8) (input logic clk);${BODY}`],
        ['comment after the module name', `module m // import nothing\n(input logic clk);${BODY}`],
        ['ports without direction', 'module m(a, b);\n  input a;\n  output b;\n  assign b = a;\nendmodule\n'],
        ['modport in one line', 'interface i;\n  logic a;\n  //! ports\n\n  modport m (input a);\nendinterface\n'],
        ['type in a parameter', 'module m ();\n  sub #(.T(logic signed)) u (.a(b));\nendmodule\n'],
        ['string in a parameter', 'module m ();\n  sub #(.F("my  file.txt")) u (.a(b));\nendmodule\n'],
        ['operators in a port', 'module m ();\n  sub u (.a(b & &c), .d(e - -f), .g({h, i}));\nendmodule\n'],
        ['line comment in a port', 'module m ();\n  sub u (.a(b) // input\n  );\nendmodule\n'],
        ['line comment in a parameter', 'module m ();\n  sub #(.W(8) // width\n  ) u (.a(b));\nendmodule\n'],
    ];

    it.each(code_list)('does not break the code: %s', async (_name, code) => {
        for (const one_bind_per_line of [true, false]) {
            const config: cfg.e_formatter_s3sv = {
                indentation_size: 2,
                use_tabs: false,
                one_bind_per_line: one_bind_per_line,
                one_declaration_per_line: false
            };
            const result = await new S3sv().format_from_code(code, config, "");

            expect(result.successful).toBe(true);
            expect(get_tokens(result.code_formatted)).toEqual(get_tokens(code));
        }
    });

    it('formats a header with import and parameters', async () => {
        const config: cfg.e_formatter_s3sv = {
            indentation_size: 2,
            use_tabs: false,
            one_bind_per_line: false,
            one_declaration_per_line: false
        };
        const code = 'module m import p1::*; #(parameter W = 8) (input logic clk, output logic [W-1:0] q);\n'
            + 'assign q = clk;\nendmodule\n';
        const result = await new S3sv().format_from_code(code, config, "");

        expect(normalize_breakline_windows(result.code_formatted)).toBe([
            'module m',
            '  import p1::*;',
            '#(parameter W = 8) (',
            '  input  logic         clk,',
            '  output logic [W-1:0] q',
            ');',
            '  assign q = clk;',
            'endmodule',
            ''
        ].join('\n'));
    });
});
