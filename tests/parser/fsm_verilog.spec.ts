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

/** Get the transitions of the state machines: { state: ["destination (condition)"] } */
async function get_fsm(process: string) {
    const code = `
module fsm (input clk);
    reg [2:0] state, next;
    ${process}
endmodule`;
    const result = await parser.get_svg_sm(code, '!');
    expect(result.svg.length).toBe(result.structure.length);
    result.svg.forEach((inst: any) => expect(inst.image).toContain('<svg'));

    return result.structure.map((fsm: any) => {
        const states: any = {};
        fsm.states.forEach((state: any) => {
            states[state.name] = state.transitions.map((inst: any) => {
                const condition = inst.condition.trim().replace(/\n/g, ' and ');
                return condition === '' ? inst.destination : `${inst.destination} (${condition})`;
            });
        });
        return states;
    });
}

describe('Verilog state machines', () => {
    it('Process without begin and end', async () => {
        const case_block = `
        case (state)
            A: next = B;
            B: if (go) next = A;
        endcase`;
        const expected = [{ A: ['B'], B: ['A (go)'] }];
        expect(await get_fsm(`always_comb ${case_block}`)).toEqual(expected);
        expect(await get_fsm(`always @(*) ${case_block}`)).toEqual(expected);
        expect(await get_fsm(`always @(*) begin ${case_block} end`)).toEqual(expected);

        expect(await get_fsm(`
        always @(posedge clk)
            if (rst) state <= A;
            else case (state)
                A: state <= B;
                B: state <= A;
            endcase`)).toEqual([{ A: ['B'], B: ['A'] }]);
    });

    it('Process without state machine', async () => {
        expect(await get_fsm('always @(posedge clk) state <= next;')).toEqual([]);
        expect(await get_fsm('always @(posedge clk) if (rst) state <= A; else state <= next;')).toEqual([]);
    });

    it('Several states in the same case item', async () => {
        expect(await get_fsm(`
        always @(*) begin
            case (state)
                3'd0: next = 3'd1;
                3'd1: if (go) next = 3'd2; else next = 3'd4;
                3'd2, 3'd3: next = 3'd0;
                3'd4: next = 3'd3;
                default: next = 3'd0;
            endcase
        end`)).toEqual([{
            "3'd0": ["3'd1"],
            "3'd1": ["3'd2 (go)", "3'd4 (not (go))"],
            "3'd2": ["3'd0"],
            "3'd3": ["3'd0"],
            "3'd4": ["3'd3"],
        }]);
    });

    it('Conditional operator', async () => {
        expect(await get_fsm(`
        always_comb
            case (state)
                A: next = go ? B : A;
                B: next = (count[3:0] == 2) ? C : stop ? A : state;
                C: if (x) next = (y ? A : B); else next = pkg::D;
            endcase`)).toEqual([{
            A: ['B (go)', 'A (not (go))'],
            B: [
                'C ((count[3:0] == 2))',
                'A (not ((count[3:0] == 2)) and stop)',
                'B (not ((count[3:0] == 2)) and not (stop))'
            ],
            C: ['A (y and x)', 'B (not (y) and x)', 'pkg::D (not (x))'],
            'pkg::D': [],
        }]);
    });

    it('The state does not change', async () => {
        expect(await get_fsm(`
        always @(posedge clk)
            case (state)
                A: if (go) state <= B; else state <= state;
                B: state <= stop ? A : state;
            endcase`)).toEqual([{ A: ['B (go)', 'A (not (go))'], B: ['A (stop)', 'B (not (stop))'] }]);
    });

    it('A state machine that can not be drawn', async () => {
        expect(await get_fsm(`
        always @(posedge clk)
            case (state)
                A: state <= {go, 1'b1};
            endcase`)).toEqual([]);
    });
});
