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
});
