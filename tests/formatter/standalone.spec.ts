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
import { Standalone_vhdl } from '../../src/colibri/formatter/standalone_vhdl';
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

describe('standalone_vhdl', () => {
    jest.setTimeout(1000000);

    beforeAll(() => {
        create_output();
    });
    it('vhdl_case_0', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'case_0.vhd');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_standalone = {
            keyword_case: cfg.e_formatter_standalone_keyword_case.lowercase,
            name_case: cfg.e_formatter_standalone_name_case.lowercase,
            indentation: "  ",
            align_port_generic: true,
            align_comment: false,
            remove_comments: true,
            remove_reports: false,
            check_alias: true,
            new_line_after_then: cfg.e_formatter_standalone_new_line_after_then.new_line,
            new_line_after_semicolon: cfg.e_formatter_standalone_new_line_after_semicolon.new_line,
            new_line_after_else: cfg.e_formatter_standalone_new_line_after_else.new_line,
            new_line_after_port: cfg.e_formatter_standalone_new_line_after_port.new_line,
            new_line_after_generic: cfg.e_formatter_standalone_new_line_after_generic.new_line
        };

        const formatter = new Standalone_vhdl();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'case_0.vhd');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'case_0.vhd'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });
    it('vhdl_case_0b', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'case_0b.vhd');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_standalone = {
            keyword_case: cfg.e_formatter_standalone_keyword_case.uppercase,
            name_case: cfg.e_formatter_standalone_name_case.uppercase,
            indentation: "  ",
            align_port_generic: true,
            align_comment: false,
            remove_comments: true,
            remove_reports: false,
            check_alias: true,
            new_line_after_then: cfg.e_formatter_standalone_new_line_after_then.new_line,
            new_line_after_semicolon: cfg.e_formatter_standalone_new_line_after_semicolon.new_line,
            new_line_after_else: cfg.e_formatter_standalone_new_line_after_else.new_line,
            new_line_after_port: cfg.e_formatter_standalone_new_line_after_port.new_line,
            new_line_after_generic: cfg.e_formatter_standalone_new_line_after_generic.new_line
        };

        const formatter = new Standalone_vhdl();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'case_0b.vhd');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'case_0b.vhd'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });
    it('vhdl_case_0c', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'case_0c.vhd');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_standalone = {
            keyword_case: cfg.e_formatter_standalone_keyword_case.uppercase,
            name_case: cfg.e_formatter_standalone_name_case.uppercase,
            indentation: "  ",
            align_port_generic: true,
            align_comment: false,
            remove_comments: true,
            remove_reports: false,
            check_alias: true,
            new_line_after_then: cfg.e_formatter_standalone_new_line_after_then.new_line,
            new_line_after_semicolon: cfg.e_formatter_standalone_new_line_after_semicolon.new_line,
            new_line_after_else: cfg.e_formatter_standalone_new_line_after_else.new_line,
            new_line_after_port: cfg.e_formatter_standalone_new_line_after_port.no_new_line,
            new_line_after_generic: cfg.e_formatter_standalone_new_line_after_generic.no_new_line
        };

        const formatter = new Standalone_vhdl();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'case_0c.vhd');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'case_0c.vhd'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });
    it('vhdl_case_1', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'case_1.vhd');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_standalone = {
            keyword_case: cfg.e_formatter_standalone_keyword_case.lowercase,
            name_case: cfg.e_formatter_standalone_name_case.lowercase,
            indentation: "  ",
            align_port_generic: true,
            align_comment: true,
            remove_comments: false,
            remove_reports: false,
            check_alias: true,
            new_line_after_then: cfg.e_formatter_standalone_new_line_after_then.new_line,
            new_line_after_semicolon: cfg.e_formatter_standalone_new_line_after_semicolon.new_line,
            new_line_after_else: cfg.e_formatter_standalone_new_line_after_else.new_line,
            new_line_after_port: cfg.e_formatter_standalone_new_line_after_port.no_new_line,
            new_line_after_generic: cfg.e_formatter_standalone_new_line_after_generic.new_line
        };

        const formatter = new Standalone_vhdl();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'case_1.vhd');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'case_1.vhd'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });
    it('vhdl_case_2', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'case_2.vhdl');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_standalone = {
            keyword_case: cfg.e_formatter_standalone_keyword_case.lowercase,
            name_case: cfg.e_formatter_standalone_name_case.lowercase,
            indentation: "    ",
            align_port_generic: true,
            align_comment: true,
            remove_comments: false,
            remove_reports: false,
            check_alias: true,
            new_line_after_then: cfg.e_formatter_standalone_new_line_after_then.new_line,
            new_line_after_semicolon: cfg.e_formatter_standalone_new_line_after_semicolon.new_line,
            new_line_after_else: cfg.e_formatter_standalone_new_line_after_else.new_line,
            new_line_after_port: cfg.e_formatter_standalone_new_line_after_port.no_new_line,
            new_line_after_generic: cfg.e_formatter_standalone_new_line_after_generic.no_new_line
        };

        const formatter = new Standalone_vhdl();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'case_2.vhdl');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'case_2.vhdl'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });
    it('vhdl_case_3', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'case_3.vhdl');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_standalone = {
            keyword_case: cfg.e_formatter_standalone_keyword_case.uppercase,
            name_case: cfg.e_formatter_standalone_name_case.uppercase,
            indentation: "      ",
            align_port_generic: true,
            align_comment: false,
            remove_comments: false,
            remove_reports: false,
            check_alias: true,
            new_line_after_then: cfg.e_formatter_standalone_new_line_after_then.new_line,
            new_line_after_semicolon: cfg.e_formatter_standalone_new_line_after_semicolon.new_line,
            new_line_after_else: cfg.e_formatter_standalone_new_line_after_else.new_line,
            new_line_after_port: cfg.e_formatter_standalone_new_line_after_port.no_new_line,
            new_line_after_generic: cfg.e_formatter_standalone_new_line_after_generic.no_new_line
        };

        const formatter = new Standalone_vhdl();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'case_3.vhdl');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'case_3.vhdl'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });
    it('vhdl_case_4', async () => {
        const code_to_format = path_lib.join(__dirname, 'helpers', 'case_4.vhdl');
        const code = read_file_sync(code_to_format);

        const config: cfg.e_formatter_standalone = {
            keyword_case: cfg.e_formatter_standalone_keyword_case.lowercase,
            name_case: cfg.e_formatter_standalone_name_case.lowercase,
            indentation: "  ",
            align_port_generic: true,
            align_comment: true,
            remove_comments: false,
            remove_reports: false,
            check_alias: true,
            new_line_after_then: cfg.e_formatter_standalone_new_line_after_then.new_line,
            new_line_after_semicolon: cfg.e_formatter_standalone_new_line_after_semicolon.new_line,
            new_line_after_else: cfg.e_formatter_standalone_new_line_after_else.new_line,
            new_line_after_port: cfg.e_formatter_standalone_new_line_after_port.new_line,
            new_line_after_generic: cfg.e_formatter_standalone_new_line_after_generic.new_line
        };

        const formatter = new Standalone_vhdl();
        const result = await formatter.format_from_code(code, config, "");

        const output_path = path_lib.join(C_OUTPUT_BASE_PATH, 'case_4.vhdl');
        save_file_sync(output_path, result.code_formatted);

        expect(result.successful).toBe(true);
        const expected_result = read_file_sync(path_lib.join(C_EXPECTED_BASE_PATH, 'case_4.vhdl'));
        const expected_result_fix = normalize_breakline_windows(expected_result);
        expect(result.code_formatted).toBe(expected_result_fix);
    });

    // The formatter can only change the spaces and the case: the words must be the same
    function get_tokens(code: string): string[] {
        return code.toLowerCase().match(/\w+|[^\s\w]/g) ?? [];
    }

    const code_list: [string, string][] = [
        ['entity in one line', 'entity e is port (a : in std_logic; b : out std_logic); end entity;\n'],
        ['entity with generic in one line',
            'entity e is generic (G : integer := 1); port (a : in std_logic); end entity;\n'],
        ['component in one line',
            'architecture r of e is\n  component c is port (a : in std_logic); end component;\n'
            + '  component d generic (G : integer); port (a : in std_logic); end component;\nbegin\nend architecture;\n'],
        ['instances in one line',
            'architecture r of e is\nbegin\n  u0 : entity work.foo port map (a => b);\n'
            + '  u1 : entity work.foo generic map (G => 1) port map (a => b);\n'
            + '  u2 : foo port map (a => b);\nend architecture;\n'],
        ['instance with port map in the first line',
            'architecture r of e is\nbegin\n  u0 : entity work.foo port map (\n    a => b,\n    c => d\n  );\nend architecture;\n'],
        ['package with generic', 'package p is generic (type t; G : integer); end package;\n'],
        ['names with port and generic',
            'entity e is\n  generic (PORT_W : integer; MY_PORT : integer; generic_a : integer);\n'
            + '  port (port_a : in std_logic; a_port : in std_logic);\nend entity;\n'],
    ];

    it.each(code_list)('does not break the code: %s', async (_name, code) => {
        for (const mode of ['new_line', 'no_new_line', 'none']) {
            const config: cfg.e_formatter_standalone = {
                ...cfg.get_default_config().formatter.standalone,
                new_line_after_port: <cfg.e_formatter_standalone_new_line_after_port>mode,
                new_line_after_generic: <cfg.e_formatter_standalone_new_line_after_generic>mode
            };
            const result = await new Standalone_vhdl().format_from_code(code, config, "");

            expect(result.successful).toBe(true);
            expect(get_tokens(result.code_formatted)).toEqual(get_tokens(code));
        }
    });

    describe('PSL and case', () => {
        const format = async (lines: string[]) => {
            const code = ['architecture a of e is', 'begin', ...lines, 'end architecture;'].join('\n');
            const options = { ...cfg.get_default_config().formatter.standalone };
            const result = await new Standalone_vhdl().format_from_code(code, options, '');
            expect(result.successful).toBe(true);
            return result.code_formatted.split('\n').slice(2, -1);
        };

        it.each([
            'p0 : assert always {a} |=> {b};',
            'p1 : assert always {cnt = MAX - 1} |-> {b = \'1\'} report "a |=> b" severity failure;',
            'p2 : assert always a -> next[3] (b);',
            'p3 : assert always (a <-> b);',
            'p4 : assert always {a[*3]; b[+]; c[->2]; d[=1]} |=> {b && c};',
            'p5 : assert always {a; {b[*]; c}} |-> {b || c}!; -- {a; b} |-> c',
        ])('does not change the PSL operators: %s', async (line) => {
            expect(await format([line])).toEqual([`  ${line}`]);
        });

        it.each([
            "c <= '$';",
            "c <= '$' & '`' & 'a'; -- costs $' $& $1 $$",
            's <= "$& $1 $$ $\'";',
        ])('does not change the character $: %s', async (line) => {
            expect(await format([line, 'a <= b;'])).toEqual([`  ${line}`, '  a <= b;']);
        });

        it('formats the operators that are not PSL', async () => {
            expect(await format(['a<=b-c;', 'a<=b&c;', 'a<=(b=>c,d=>e|f);'])).toEqual([
                '  a <= b - c;', '  a <= b & c;', '  a <= (b => c, d => e | f);'
            ]);
        });

        const case_code = [
            '  process (clk)',
            '  begin',
            '    case state is',
            '      when A =>',
            "        if x = '1' then",
            '          y <= a;',
            '        end if;',
            '      when B | C =>',
            '        y   <= b;',
            '        zzz <= c;',
            '      when D => -- comment',
            '        y <= d;',
            '      when E      => null;',
            '      when F      => y <= f; -- comment',
            '      when others =>',
            '        lbl : for i in 0 to 3 loop',
            '          v(i) := (others => 0);',
            '        end loop;',
            '    end case;',
            '    y <= e;',
            '  end process;',
        ];

        it('writes in a new line the code of a when with several statements', async () => {
            const code = case_code.join('\n').replace(/(when (?:A|B \| C|others) =>)\n +/g, '$1 ').split('\n');
            expect(code.length).toBe(case_code.length - 3);
            expect(await format(code)).toEqual(case_code);
        });

        it('does not change a case with the correct format', async () => {
            expect(await format(case_code)).toEqual(case_code);
        });
    });
});
