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

/** Get the transitions of the state machines: { state: ["destination (condition)"] } */
async function get_fsm(code: string) {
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

const get_architecture = (name: string, body: string) => `
architecture ${name} of state_machine is
  type state_type is (STATE_0, STATE_1, STATE_2);
  signal state : state_type;
begin
  process (state, input) begin
    case( state ) is
      when STATE_0 => state <= STATE_1;
      when STATE_1 => state <= STATE_2;
      when STATE_2 => ${body}
    end case;
  end process;
end ${name};`;

const entity = `
entity state_machine is
  port(clk : in bit; input : in bit_vector(1 downto 0));
end state_machine;`;

describe('VHDL state machines', () => {
    const case_body = `
        case (input) is
          when "00" => state <= STATE_1;
          when "01" => state <= STATE_2;
          when others => state <= STATE_0;
        end case;`;
    const case_expected = {
        STATE_0: ['STATE_1'],
        STATE_1: ['STATE_2'],
        STATE_2: [
            'STATE_1 (input = "00")', 'STATE_2 (input = "01")',
            'STATE_0 (not (input = "00") and not (input = "01"))'
        ],
    };

    it('Nested case', async () => {
        expect(await get_fsm(entity + get_architecture('rtl', case_body))).toEqual([case_expected]);
        expect(await get_fsm(entity + get_architecture('rtl', case_body.replace('(input)', 'input'))))
            .toEqual([case_expected]);
    });

    it('Nested case without changes of state', async () => {
        expect(await get_fsm(entity + get_architecture('rtl', `
        case input is
          when "00" => count <= 1;
          when others => null;
        end case;
        state <= STATE_0;`))).toEqual([{ STATE_0: ['STATE_1'], STATE_1: ['STATE_2'], STATE_2: ['STATE_0'] }]);
    });

    it('Nested case inside an if', async () => {
        const result = await get_fsm(entity + get_architecture('rtl', `
        if clk = '1' then
          case input is
            when "00" => state <= STATE_1;
            when others => state <= STATE_0;
          end case;
        end if;`));
        expect(result[0].STATE_2).toEqual([
            `STATE_1 (input = "00" and clk = '1')`, `STATE_0 (not (input = "00") and clk = '1')`]);
    });

    it('Several architectures', async () => {
        expect(await get_fsm(entity + get_architecture('arch_0', 'state <= STATE_0;')
            + get_architecture('arch_1', case_body))).toEqual([
            { STATE_0: ['STATE_1'], STATE_1: ['STATE_2'], STATE_2: ['STATE_0'] },
            case_expected
        ]);
    });

    it('State in a record with variables', async () => {
        // Two process style: r is the register and v is the next value
        expect(await get_fsm(`${entity}
architecture rtl of state_machine is
  type state_type is (Idle_s, Data_s, Last_s);
  type record_t is record
    Fsm : state_type;
    Count : integer;
  end record;
  signal r, r_next : record_t;
begin
  p_comb : process (all) is
    variable v : record_t;
  begin
    v := r;
    case r.Fsm is
      when Idle_s =>
        v.Count := 0;
        if input = "01" then
          v.Fsm := Data_s;
        end if;
      when Data_s =>
        v.Count := v.Count + 1;
        case input is
          when "00" => v.Fsm := Last_s;
          when others => null;
        end case;
      when Last_s => v.Fsm := Idle_s;
      when others => null;
    end case;
    case r.Count is
      when 0 => v.Count := 3 + r.Count;
      when others => null;
    end case;
    r_next <= v;
  end process;
end rtl;`)).toEqual([{
            Idle_s: ['Data_s (input = "01")'],
            Data_s: ['Last_s (input = "00")'],
            Last_s: ['Idle_s'],
        }]);
    });
});
