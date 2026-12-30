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
    parser = await new Factory().get_parser(LANGUAGE.SYSTEMVERILOG);
});

async function get_parameters(code: string) {
    const element = await parser.get_all(code, '!');
    return element.get_generic_array().map((inst: any) =>
        [inst.info.name, inst.type, inst.default_value, inst.info.description.trim()]);
}

async function get_constants(code: string) {
    const element = await parser.get_all(code, '!');
    return element.get_constant_array().map((inst: any) => [inst.info.name, inst.type, inst.default_value]);
}

async function get_port_names(code: string) {
    const element = await parser.get_all(code, '!');
    return element.get_port_array().map((inst: any) => inst.info.name);
}

describe('Verilog parameters', () => {
    it('The type and the value use other parameters', async () => {
        const code = `
module abc # (
    parameter int   WIDTH_VMID = 8,
    //! Master ID attribute
    parameter logic [WIDTH_FW_REQID-1:0] PCIE_MSTR_ID_DEFAULT = 6'b111100,
    //! Default VMID
    parameter logic [WIDTH_VMID-1:0] VMID_DEFAULT = {WIDTH_VMID{1'b0}},
    parameter logic [WIDTH_VMID_CODE-1:0] VMID_CODE_DEFAULT = 5'b00001
) (
    input ina,
    output outz
);
endmodule`;
        expect(await get_parameters(code)).toEqual([
            ['WIDTH_VMID', 'int', '8', ''],
            ['PCIE_MSTR_ID_DEFAULT', 'logic [WIDTH_FW_REQID-1:0]', "6'b111100", 'Master ID attribute'],
            ['VMID_DEFAULT', 'logic [WIDTH_VMID-1:0]', "{WIDTH_VMID{1'b0}}", 'Default VMID'],
            ['VMID_CODE_DEFAULT', 'logic [WIDTH_VMID_CODE-1:0]', "5'b00001", ''],
        ]);
        expect(await get_port_names(code)).toEqual(['ina', 'outz']);
    });

    it('Several parameters with only one keyword', async () => {
        const code = `
module abc #(
    parameter A = 8, B = A + 1, int C = 3
) (
    input ina
);
endmodule`;
        expect(await get_parameters(code)).toEqual([
            ['A', '', '8', ''],
            ['B', '', 'A + 1', ''],
            ['C', 'int', '3', ''],
        ]);
    });

    it('Type parameters', async () => {
        const code = `
module mapping #(
    parameter type x_t = type(logic[1:-14]), //! x data type
    parameter type y_t = logic [7:0], //! y data type
    parameter type z_t,
    parameter int W = 3
)(
    input logic clock,
    output logic o_done
);
endmodule`;
        expect(await get_parameters(code)).toEqual([
            ['x_t', 'type', 'type(logic[1:-14])', 'x data type'],
            ['y_t', 'type', 'logic [7:0]', 'y data type'],
            ['z_t', 'type', '', ''],
            ['W', 'int', '3', ''],
        ]);
        expect(await get_port_names(code)).toEqual(['clock', 'o_done']);
    });

    it('Functions in the value', async () => {
        const code = `
module fifo #(
    parameter DEPTH = 16,
    parameter BITS = $clog2(DEPTH) + 1, //! Bits
    parameter OTHER = $clog2((DEPTH + 1) * $bits(DEPTH)), LAST = 3
) (
    input [$clog2(DEPTH)-1:0] address,
    output [$bits(data_t)-1:0] data
);
    localparam FIFO_DEPTH_BITS = $clog2(FIFO_QUEUE_DEPTH);
    localparam CUSTOM = get_depth(DEPTH) * 2;
    typedef logic [$clog2(DEPTH)-1:0] address_t; //! $clog2(DEPTH) bits
    reg [$clog2(DEPTH)-1:0] counter;
endmodule`;
        expect(await get_parameters(code)).toEqual([
            ['DEPTH', '', '16', ''],
            ['BITS', '', '$clog2(DEPTH) + 1', 'Bits'],
            ['OTHER', '', '$clog2((DEPTH + 1) * $bits(DEPTH))', ''],
            ['LAST', '', '3', ''],
        ]);
        expect(await get_constants(code)).toEqual([
            ['FIFO_DEPTH_BITS', '', '$clog2(FIFO_QUEUE_DEPTH)'],
            ['CUSTOM', '', 'get_depth(DEPTH) * 2'],
        ]);

        const element = await parser.get_all(code, '!');
        expect(element.get_port_array().map((inst: any) => [inst.info.name, inst.type])).toEqual([
            ['address', '[$clog2(DEPTH)-1:0]'],
            ['data', '[$bits(data_t)-1:0]'],
        ]);
        expect(element.get_type_array().map((inst: any) => [inst.info.name, inst.type, inst.info.description.trim()]))
            .toEqual([['address_t', 'logic [$clog2(DEPTH)-1:0]', '$clog2(DEPTH) bits']]);
        expect(element.get_signal_array().map((inst: any) => inst.type)).toEqual(['reg [$clog2(DEPTH)-1:0]']);
    });

    it('Structures in the value', async () => {
        const code = `
module test
 #( parameter          CLK = 100
  , parameter param_t  PARAM1 = '{x: 8'h00, y: 8'h00, default: '0} //! 1st param structure
  , parameter param_t  PARAM2 = param_t'{
        x: 8'h00, // }
        y: '{0, 1}
    }
 )
 (
    input a, //! Port a
    output b
 );
    localparam int LIST [2] = '{1, 2};
endmodule`;
        expect(await get_parameters(code)).toEqual([
            ['CLK', '', '100', ''],
            ['PARAM1', 'param_t', "'{x: 8'h00, y: 8'h00, default: '0}", '1st param structure'],
            ['PARAM2', 'param_t', "param_t'{\n        x: 8'h00, // }\n        y: '{0, 1}\n    }", ''],
        ]);
        expect(await get_port_names(code)).toEqual(['a', 'b']);
        expect(await get_constants(code)).toEqual([['LIST', '', "'{1, 2}"]]);
    });
});
