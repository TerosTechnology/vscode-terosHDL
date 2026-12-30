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

const get_descriptions = (list: any[]) => list.map(inst => [inst.info.name, inst.info.description.trim()]);

describe('VHDL declarations', () => {
    it('Comment of the last signal', async () => {
        const code = (comments: string) => `
entity last_signal is
end entity last_signal;
architecture test of last_signal is
    signal signal1 : std_logic; --! signal 1 comment
    signal signal2 : std_logic; --! signal 2 comment
${comments}
end architecture test;`;

        for (const comments of ['begin', 'begin\n    -- comment', '    -- comment\nbegin',
            'begin\n    --! my process\n    p: process(a) begin b <= a; end process;']) {
            const element = await parser.get_all(code(comments), '!');
            expect(get_descriptions(element.get_signal_array())).toEqual([
                ['signal1', 'signal 1 comment'], ['signal2', 'signal 2 comment']]);
            element.get_process_array().forEach((inst: any) => {
                expect(inst.info.description.trim()).toBe('my process');
            });
        }
    });

    it('Comment of the last constant of a package', async () => {
        const element = await parser.get_all(`
package pkg is
    constant A : integer := 1; --! first
    --! second
    constant B : integer := 2;
    constant C : integer := 3; --! third
    -- end of the package
end package pkg;`, '!');
        expect(get_descriptions(element.get_constant_array())).toEqual([['A', 'first'], ['B', 'second'], ['C', 'third']]);
    });

    it('Package before the entity', async () => {
        const code = `
library IEEE;
use IEEE.Std_Logic_1164.all;
--! the package
package top_Comp_Pkg is
  component top is
    generic (W : integer := 3);
    port (a : in std_logic);
  end component top;
end package top_Comp_Pkg;

library IEEE;
use IEEE.Std_Logic_1164.all;
--! my entity
entity top is
  generic (W : integer := 3); --! width
  port (
    a : in std_logic; --! port a
    b : out std_logic
  );
end entity top;

architecture body_top of top is
  type state_t is (IDLE, RUN);
  signal state : state_t; --! signal state
begin
  --! my process
  p: process(a) begin
    case state is
      when IDLE => state <= RUN;
      when RUN => state <= IDLE;
    end case;
  end process;
end architecture body_top;`;
        const element = await parser.get_all(code, '!');
        expect(element.hdl_type).toBe('entity');
        expect(element.name).toBe('top');
        expect(element.description.trim()).toBe('my entity');
        expect(element.get_generic_array().map((inst: any) => inst.info.name)).toEqual(['W']);
        expect(get_descriptions(element.get_port_array())).toEqual([['a', 'port a'], ['b', '']]);
        expect(get_descriptions(element.get_signal_array())).toEqual([['state', 'signal state']]);
        expect(get_descriptions(element.get_process_array())).toEqual([['p', 'my process']]);

        const fsm = await parser.get_svg_sm(code, '!');
        expect(fsm.structure.map((inst: any) => inst.state_variable_name)).toEqual(['state']);
    });

    it('Architecture of the entity', async () => {
        const element = await parser.get_all(`
entity first is end;
entity second is end;
architecture rtl of second is signal b : bit; begin end;
architecture rtl of FIRST is signal a : bit; begin end;`, '!');
        expect(element.name).toBe('first');
        expect(element.get_signal_array().map((inst: any) => inst.info.name)).toEqual(['a']);
    });

    it('VHDL-2008 generics', async () => {
        const element = await parser.get_all(`
entity e is
  generic (
    type data_t; --! my type
    --! my function
    pure function f(a : data_t;
      b : integer) return boolean is <>;
    procedure p(x : integer); --! my procedure
    package pk is new work.pkg generic map (<>);
    W : integer := 3 --! width
  );
end entity;`, '!');
        expect(get_descriptions(element.get_generic_array())).toEqual([
            ['data_t', 'my type'], ['f', 'my function'], ['p', 'my procedure'], ['pk', ''], ['W', 'width']]);
        expect(element.get_generic_array().map((inst: any) => [inst.type, inst.subtype])).toEqual([
            ['type', 'type data_t'],
            ['function', 'pure function f(a : data_t; b : integer) return boolean is <>'],
            ['procedure', 'procedure p(x : integer)'],
            ['package', 'package pk is new work.pkg generic map (<>)'],
            ['integer', ''],
        ]);
    });

    it('Procedures and functions of a testbench', async () => {
        const element = await parser.get_all(`
entity tb is end;
architecture rtl of tb is
  --! write a value
  procedure write_value(signal s : out bit; constant n : integer) is begin null; end procedure;
  function get_value(n : integer) return bit is begin return '1'; end function; --! get a value
begin
  --! main process
  main: process
    variable v : integer; --! variable
    --! check the value
    --! of n
    procedure check(n : integer) is begin null; end procedure;
    procedure without_comment is begin null; end procedure;
    procedure inline_comment; --! inline
  begin
    wait;
  end process;
end rtl;`, '!');
        expect(get_descriptions(element.get_function_array())).toEqual([
            ['write_value', 'write a value'], ['get_value', 'get a value'],
            ['check', 'check the value\n of n'], ['without_comment', ''], ['inline_comment', 'inline']]);
        expect(element.get_function_array().map((inst: any) => [inst.arguments, inst.return])).toEqual([
            ['(signal s : out bit; constant n : integer)', ''], ['(n : integer)', 'return bit'],
            ['(n : integer)', ''], ['', ''], ['', '']]);
        expect(get_descriptions(element.get_process_array())).toEqual([['main', 'main process']]);
    });
});
