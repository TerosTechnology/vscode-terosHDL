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
import * as common_documenter from "../../src/colibri/documenter/common";
import { Documenter } from "../../src/colibri/documenter/documenter";
import { LANGUAGE } from "../../src/colibri/common/general";
import * as cfg from "../../src/colibri/config/config_declaration";
import { t_documenter_options } from "../../src/colibri/config/auxiliar_config";

const HTML = common_documenter.doc_output_type.HTML;
const MARKDOWN = common_documenter.doc_output_type.MARKDOWN;

const configuration: t_documenter_options = {
    generic_visibility: cfg.e_documentation_general_generics.all,
    port_visibility: cfg.e_documentation_general_ports.all,
    signal_visibility: cfg.e_documentation_general_signals.all,
    constant_visibility: cfg.e_documentation_general_constants.all,
    type_visibility: cfg.e_documentation_general_types.all,
    task_visibility: cfg.e_documentation_general_tasks.all,
    function_visibility: cfg.e_documentation_general_functions.all,
    instantiation_visibility: cfg.e_documentation_general_instantiations.all,
    process_visibility: cfg.e_documentation_general_process.all,
    language: cfg.e_documentation_general_language.english,
    vhdl_symbol: '!',
    verilog_symbol: '!',
    enable_fsm: true
};

const documenter = new Documenter();
let output_dir = '';

beforeAll(() => {
    output_dir = fs.mkdtempSync(path_lib.join(os.tmpdir(), 'teroshdl_document_'));
});

afterAll(() => {
    fs.rmSync(output_dir, { recursive: true });
});

async function get_document(code: string, language: LANGUAGE, output_type: common_documenter.doc_output_type) {
    const result = await documenter.get_document(code, language, configuration, true, 'file.hdl', output_dir, false,
        output_type);
    expect(result.error).toBe(false);
    // Remove the styles of the document
    return output_type === HTML ? result.document.split('</head>').pop() as string : result.document;
}

describe('Document', () => {
    it('VHDL-2008 generics', async () => {
        const document = await get_document(`
entity e is
    generic (function f(s: bit) return boolean; W : integer := 3);
    port (a : in bit);
end entity;`, LANGUAGE.VHDL, MARKDOWN);
        expect(document).toMatch(/\| f +\| function f\(s: bit\) return boolean +\| +\| +\|/);
        expect(document).toMatch(/\| W +\| integer +\| 3 +\| +\|/);
    });

    it('SystemVerilog macros in HTML', async () => {
        const document = await get_document(`
module test(input [\`A-1:0] p, output [\`B:0] q);
//! signal \`A and \`B
reg [\`A-1:0] testReg [0:\`A-1];
//! function \`A and \`B
function [\`A-1:0] f; input [\`B-1:0] x; f = x; endfunction
//! task \`A and \`B
task t(input [\`A-1:0] x, input [\`B-1:0] y); begin end endtask
//! process \`A and \`B
always @(posedge p[\`A-1] or posedge q[\`B]) begin testReg[0] <= 0; end
//! instance \`A and \`B
other #(.W(3)) other_i (.a(p));
endmodule`, LANGUAGE.SYSTEMVERILOG, HTML);
        expect(document).not.toContain('<code>');
        for (const text of ['[`A-1:0]', '[`B:0]', 'testReg [0:`A-1]', 'signal `A and `B', '(input [`B-1:0] x',
            'function `A and `B', 'task `A and `B', '@(posedge p[`A-1] or posedge q[`B])', 'process `A and `B',
            'instance `A and `B']) {
            expect(document).toContain(text);
        }
    });

    it('Code in the description of a process', async () => {
        const document = await get_document(`
module test(input p);
//! It uses \`code\` and \`MACRO here
always @(posedge p) begin end
//! It uses \`\`\`block\`\`\` here
always @(negedge p) begin end
endmodule`, LANGUAGE.SYSTEMVERILOG, HTML);
        expect(document).toContain('It uses <code>code</code> and `MACRO here');
        expect(document).toContain('<code>block</code>');
    });

    it('The style of a waveform does not change the other diagrams', async () => {
        const document = await get_document(`
--! { signal: [{ name: "Alfa", wave: "01.zx" }] }
entity e is port (a : in bit); end entity;`, LANGUAGE.VHDL, HTML);
        const styles = document.match(/<style[^>]*>[^<]*/g) as string[];
        expect(styles).toHaveLength(1);
        expect(styles[0]).toMatch(/>\.WaveDrom text\{font-size:11pt/);
        expect(styles[0]).not.toMatch(/[>}]text\{/);
        expect(document).toMatch(/<svg [^>]*class="WaveDrom"/);
        // The elements inside <use> are not descendants of the svg, the class can't have a prefix
        expect(styles[0]).toContain('}.s1{');
    });

    it('A big waveform has a scroll bar', async () => {
        const code = `
--! { signal: [{ name: "Alfa", wave: "x${'2'.repeat(100)}" }] }
entity e is port (a : in bit); end entity;`;
        expect(await get_document(code, LANGUAGE.VHDL, HTML)).toMatch(
            /<span style="display:block;overflow-x:auto"><svg [^>]*class="WaveDrom"[^]*<\/svg><\/span>/);
        expect(await get_document(code, LANGUAGE.VHDL, MARKDOWN)).not.toContain('<span');
    });

    it('The texts of a wide diagram are not clipped', async () => {
        const get_diagram = async (code: string, language: LANGUAGE) => {
            await get_document(code, language, MARKDOWN);
            const svg = fs.readFileSync(path_lib.join(output_dir, 'wide.svg')).toString();
            const get_number = (text: string, attribute: string) =>
                Number((text.match(new RegExp(` ${attribute}="([\\d.]+)"`)) as string[])[1]);
            const boxes = (svg.match(/<rect [^>]*>/g) as string[]).map(inst =>
                ({ start: get_number(inst, 'x'), end: get_number(inst, 'x') + get_number(inst, 'width') }));
            const texts = (svg.match(/<text [^>]*><tspan [^>]*>[^<]*/g) as string[]).map(inst => {
                const text = (inst.split('>').pop() as string).trim();
                // Real width of the capital letters in Helvetica, without M and W
                const width = 20 * [...text].reduce((sum, item) => sum + (/[A-Z]/.test(item) ? 0.7 : 0.556), 0);
                const x = get_number(inst, 'x');
                const is_end = inst.includes('text-anchor="end"');
                return { text: text, start: is_end ? x - width : x, end: is_end ? x : x + width };
            });
            return { width: Number((svg.match(/viewBox="0 0 ([\d.]+)/) as string[])[1]), boxes: boxes, texts: texts };
        };

        const result = await get_diagram(`
entity wide is
    generic (NUMBER_OF_ELEMENTS_IN_THE_LIST : POSITIVE_NUMBER_OF_ELEMENTS_IN_THE_LIST);
    port (
        INPUT_DATA_OF_THE_BLOCK : in STD_LOGIC_VECTOR_OF_NUMBER_OF_ELEMENTS_IN_THE_LIST;
        OUTPUT_DATA_OF_THE_BLOCK : out STD_LOGIC_VECTOR_OF_NUMBER_OF_ELEMENTS_IN_THE_LIST
    );
end entity;`, LANGUAGE.VHDL);
        const [box] = result.boxes;
        expect(result.texts).toHaveLength(6);
        result.texts.forEach(text => {
            expect(text.start).toBeGreaterThan(0);
            expect(text.end).toBeLessThan(result.width);
        });
        result.texts.filter(text => !/^(STD|POSITIVE)/.test(text.text)).forEach(text => {
            expect(text.start).toBeGreaterThan(box.start);
            expect(text.end).toBeLessThan(box.end);
        });

        // The special characters are not modified
        const sv = await get_diagram('module wide(input [`A*2-1:0] a, output b); endmodule', LANGUAGE.SYSTEMVERILOG);
        expect(sv.texts.map(inst => inst.text)).toContain('[`A*2-1:0]');
    });

    describe('Custom section', () => {
        const BITFIELD = '{ reg: [{ name: "enable", bits: 1 }, { name: "mode", bits: 7 }] }';
        const FENCE = '```';

        const get_custom_document = async (text: string, output_type: common_documenter.doc_output_type) => {
            const file = path_lib.join(output_dir, 'registers.md');
            fs.writeFileSync(file, text);
            return await get_document(`
--! @custom_section_begin ${file}
--! Description
entity e is port (a : in bit); end entity;`, LANGUAGE.VHDL, output_type);
        };

        it('has the bitfields and the waveforms in HTML', async () => {
            const document = await get_custom_document(
                `# Registers\n\nControl:\n\n${BITFIELD}\n\nWave:\n\n{ signal: [{ name: "clk", wave: "p.." }] }\n\nEnd`,
                HTML);
            expect(document.match(/<svg [^>]*class="WaveDrom"/g)).toHaveLength(2);
            expect(document).toContain('>enable</tspan>');
            expect(document).not.toContain('{ reg:');
            expect(document).not.toContain('cholosimeone');
            expect(document).toMatch(/Control:[^]*>enable<[^]*Wave:[^]*>clk<[^]*End/);
        });

        it('has the bitfields as images in markdown', async () => {
            const document = await get_custom_document(`Control:\n\n${BITFIELD}\n\nEnd`, MARKDOWN);
            const image = (document.match(/!\[alt text\]\((wavedrom_\w+\.svg) "title"\)/) as string[])[1];
            expect(fs.readFileSync(path_lib.join(output_dir, image)).toString()).toContain('>enable</tspan>');
            expect(document).not.toContain('{ reg:');
        });

        it('does not change the rest of the text', async () => {
            const text = `Text with {}, { a: 1 } and $code\n\n${FENCE}json\n${BITFIELD}\n${FENCE}\n\nEnd {`;
            expect(await get_custom_document(text, MARKDOWN)).toContain(`\n${text}\n`);
            const document = await get_custom_document(text, HTML);
            expect(document).toContain('Text with {}, { a: 1 } and $code');
            expect(document).not.toContain('class="WaveDrom"');
        });
    });
});
