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

import { Template_manager } from "../../src/colibri/template/manager";
import { t_template_options } from "../../src/colibri/config/auxiliar_config";
import * as cfg from "../../src/colibri/config/config_declaration";
import { LANGUAGE } from "../../src/colibri/common/general";

const options: t_template_options = {
    header_file_path: "",
    indent_char: "  ",
    clock_generation_style: cfg.e_templates_general_clock_generation_style.inline,
    instance_style: cfg.e_templates_general_instance_style.inline,
};

async function generate(code: string, language: LANGUAGE, template: string) {
    return new Template_manager(language).generate(code, template, options, language);
}

describe('Type parameters in the Verilog templates', () => {
    const code = `
module mapping #(
    parameter type x_t = logic [7:0],
    parameter type y_t,
    parameter int W = 3
)(
    input logic clock,
    output logic o_done
);
endmodule`;

    it('Instance', async () => {
        const result = await generate(code, LANGUAGE.SYSTEMVERILOG, 'hdl_element_instance');
        for (const name of ['x_t', 'y_t', 'W', 'clock', 'o_done']) {
            expect(result).toMatch(new RegExp(`\\.${name}\\s*\\(${name}\\s*\\)`));
        }
    });

    it('Testbench', async () => {
        for (const template of ['testbench_normal', 'testbench_vunit']) {
            const result = await generate(code, LANGUAGE.SYSTEMVERILOG, template);
            expect(result).toContain('localparam type x_t = logic [7:0];');
            expect(result).toContain('localparam type y_t = logic;');
            expect(result).toContain('localparam int W = 0;');
        }
    });

    it('The VHDL component does not have types', async () => {
        const result = await generate(code, LANGUAGE.SYSTEMVERILOG, 'hdl_element_mix_component');
        expect(result).toContain('W : integer');
        expect(result).not.toContain('x_t');
    });
});

describe('VHDL-2008 generics in the templates', () => {
    const code = `
entity edge_wrapper is
    generic (
        type data_t;
        W : integer := 3;
        function edge_detector(signal s: std_logic; --! signal
            n : integer) return boolean
    );
    port (
        clk: in std_logic;
        data_out: out std_logic
    );
end entity;`;

    it('Instance', async () => {
        for (const template of ['hdl_element_instance', 'hdl_element_instance_vhdl_new']) {
            const result = await generate(code, LANGUAGE.VHDL, template);
            expect(result).toContain(`  generic map (
    data_t => data_t,
    W => W,
    edge_detector => edge_detector
  )`);
        }
    });

    it('Component', async () => {
        const result = await generate(code, LANGUAGE.VHDL, 'hdl_element_component');
        expect(result).toContain(`  generic (
    type data_t;
    W : integer;
    function edge_detector(signal s: std_logic; n : integer) return boolean
  );`);
    });

    it('Signals and testbench', async () => {
        for (const template of ['hdl_element_signal', 'testbench_normal', 'testbench_vunit']) {
            const result = await generate(code, LANGUAGE.VHDL, template);
            expect(result).toContain('constant W : integer := 3;');
            expect(result).not.toContain('constant data_t');
            expect(result).not.toContain('constant edge_detector');
        }
    });

    it('The Verilog instance only has the constants', async () => {
        const result = await generate(code, LANGUAGE.VHDL, 'hdl_element_mix_instance');
        expect(result).toContain('.W');
        expect(result).not.toContain('edge_detector');
        expect(result).not.toContain('data_t');
    });
});
