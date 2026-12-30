// Copyright 2023
// Carlos Alberto Ruiz Naranjo [carlosruiznaranjo@gmail.com]
// Ismael Perez Rojo [ismaelprojo@gmail.com]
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

import { equal } from "assert";
import { format_verilog_instance, prefix_lines } from "../../src/colibri/template/helpers/verilog_instance";
import { Template_manager } from "../../src/colibri/template/manager";
import * as cfg from "../../src/colibri/config/config_declaration";
import * as cfg_aux from "../../src/colibri/config/auxiliar_config";
import { LANGUAGE } from "../../src/colibri/common/general";

function get_config(indent_char: string): cfg_aux.t_template_options {
    return {
        header_file_path: "",
        indent_char: indent_char,
        instance_style: cfg.e_templates_general_instance_style.inline,
        clock_generation_style: cfg.e_templates_general_clock_generation_style.ifelse
    };
}

function get_items(...names: string[]) {
    return names.map(name => ({ name: name, value: name }));
}

describe('Verilog instance formatter', function () {
    it('aligns the parameters and the ports in the same columns', function () {
        equal(format_verilog_instance("top", get_items("WIDTH", "P"), get_items("clk", "result"), "  "), [
            "top # (",
            "  .WIDTH  (WIDTH ),",
            "  .P      (P     )",
            ")",
            "top_inst (",
            "  .clk    (clk   ),",
            "  .result (result)",
            ");"
        ].join("\n"));
    });

    it('has the module name when there are no parameters', function () {
        equal(format_verilog_instance("top", [], get_items("clk", "data"), "    "), [
            "top top_inst (",
            "    .clk  (clk ),",
            "    .data (data)",
            ");"
        ].join("\n"));
    });

    it('handles modules without ports', function () {
        equal(format_verilog_instance("top", get_items("P"), [], "  "), "top # (\n  .P (P)\n)\ntop_inst (\n);");
        equal(format_verilog_instance("top", [], [], "  "), "top top_inst (\n);");
    });

    it('prefixes every line when embedding an instance', function () {
        equal(prefix_lines("top top_inst (\n  .clk (clk)\n);", "  "), "  top top_inst (\n    .clk (clk)\n  );");
    });
});

describe('Verilog instance end to end', function () {
    const PORTS = "(input clk, input [7:0] data, output result);\nendmodule";

    async function generate(code: string, template: string, indent_char: string,
        language = LANGUAGE.VERILOG): Promise<string> {
        return await new Template_manager(language).generate(code, template, get_config(indent_char), language);
    }

    it.each([["2 spaces", "  "], ["4 spaces", "    "], ["tab", "\t"]])('uses the user indentation: %s',
        async function (_name, indent) {
            const code = `module top #(parameter WIDTH = 1) ${PORTS}`;
            equal(await generate(code, "hdl_element_instance", indent), [
                "top # (",
                `${indent}.WIDTH  (WIDTH )`,
                ")",
                "top_inst (",
                `${indent}.clk    (clk   ),`,
                `${indent}.data   (data  ),`,
                `${indent}.result (result)`,
                ");"
            ].join("\n"));
        });

    it('module without parameters', async function () {
        const result = await generate(`module top ${PORTS}`, "hdl_element_instance", "  ");
        equal(result.split("\n")[0], "top top_inst (");
    });

    it.each(["testbench_normal", "testbench_vunit"])('%s has the instance inside', async function (template) {
        for (const parameters of ["", "#(parameter WIDTH = 1) "]) {
            const result = await generate(`module top ${parameters}${PORTS}`, template, "  ");
            equal(/^ {2}top (top_inst|#) \($/m.test(result), true);
            equal(/^ {4}\.clk +\(clk +\),$/m.test(result), true);
            equal(/^ {2}\);$/m.test(result), true);
        }
    });

    it('SystemVerilog has the same format', async function () {
        const code = `module top ${PORTS}`;
        equal(await generate(code, "hdl_element_instance", "  ", LANGUAGE.SYSTEMVERILOG),
            await generate(code, "hdl_element_instance", "  "));
    });
});
