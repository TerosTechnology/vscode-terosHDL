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
import { get_comment_text } from "../../src/colibri/parser/utils";

const get_descriptions = (list: any[]) => list.map(inst => [inst.info.name, inst.info.description.trim()]);

describe('Block comments', () => {
    it('Get the text of the comment', () => {
        expect(get_comment_text('--! text')).toBe('! text');
        expect(get_comment_text('//! text */')).toBe('! text */');
        expect(get_comment_text('/*! text */')).toBe('! text');
        expect(get_comment_text('/*! text **/')).toBe('! text');
        expect(get_comment_text('/*!\n * a\n *\n *   b\n */')).toBe('!\na\n\n  b');
        expect(get_comment_text('/*!\n    a\n\n      * b\n*/')).toBe('!\na\n\n  * b');
    });

    it('VHDL', async () => {
        const parser: any = await new Factory().get_parser(LANGUAGE.VHDL);
        const element = await parser.get_all(`
library ieee;
/*!
   My entity
   with 2 lines
*/
entity e is
  generic (
    W : integer := 3 /*! width */
  );
  port (
    a : in bit; /*! port a */
    /*! port b */
    b : out bit
  );
end e;
architecture r of e is
  constant c : integer := 1; /*! constant c */
  /*! signal s
   * second line */
  signal s : bit;
  signal t : bit; /*! signal t */
  type state_t is (
    A, /*! state A */
    B  /*! state B */
  );
begin
  /*! my process */
  p: process(a) begin b <= a; end process;
end r;`, '!');
        expect(element.description.trim()).toBe('My entity\nwith 2 lines');
        expect(get_descriptions(element.get_generic_array())).toEqual([['W', 'width']]);
        expect(get_descriptions(element.get_port_array())).toEqual([['a', 'port a'], ['b', 'port b']]);
        expect(get_descriptions(element.get_signal_array())).toEqual([['s', 'signal s\nsecond line'], ['t', 'signal t']]);
        expect(get_descriptions(element.get_constant_array())).toEqual([['c', 'constant c']]);
        expect(get_descriptions(element.get_process_array())).toEqual([['p', 'my process']]);
        expect(get_descriptions(element.get_type_array()[0].enum_elements)).toEqual([['A', 'state A'], ['B', 'state B']]);
    });

    it('SystemVerilog', async () => {
        const parser: any = await new Factory().get_parser(LANGUAGE.SYSTEMVERILOG);
        const element = await parser.get_all(`
/*!
My
documentation is
here
*/
module a #(
  parameter W = 3 /*! width */
) (
  /*! port a
      second line */
  input a,
  /* not documentation */
  input b,
  output c /*! port c */
);
/*!
 * signal s
 * - item
 */
wire s;
wire t; /*! signal t */
/*! my process */
always @(posedge a) begin c <= b; end
endmodule`, '!');
        expect(element.description.trim()).toBe('My\ndocumentation is\nhere');
        expect(get_descriptions(element.get_generic_array())).toEqual([['W', 'width']]);
        expect(get_descriptions(element.get_port_array())).toEqual([['a', 'port a\nsecond line'], ['b', ''], ['c', 'port c']]);
        expect(get_descriptions(element.get_signal_array())).toEqual([['s', 'signal s\n- item'], ['t', 'signal t']]);
        expect(element.get_process_array()[0].info.description.trim()).toBe('my process');
    });
});
