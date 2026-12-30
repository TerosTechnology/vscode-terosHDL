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

/**
 * Verilog/SV module instantiation formatter. The "(" and ")" of all the
 * parameters and ports are aligned, the columns depend on the longest name:
 *
 *     top_module # (
 *       .WIDTH  (WIDTH )
 *     )
 *     top_module_inst (
 *       .clk    (clk   ),
 *       .result (result)
 *     );
 */

/** A single named connection of the instance (parameter or port). */
export interface t_verilog_instance_item {
    /** Name after the "." (parameter or port name). */
    name: string;
    /** Signal/expression connected inside the parenthesis. */
    value: string;
}

function get_max_length(texts: string[]): number {
    return texts.reduce((max, text) => Math.max(max, text.length), 0);
}

/**
 * Format a complete Verilog/SV module instantiation.
 * @param name Module name.
 * @param generics Parameter list (named override).
 * @param ports Port list (named connection).
 * @param indent Indentation of the parameters and ports.
 */
export function format_verilog_instance(name: string, generics: t_verilog_instance_item[],
    ports: t_verilog_instance_item[], indent: string): string {

    const items = generics.concat(ports);
    const name_length = get_max_length(items.map(item => item.name));
    const value_length = get_max_length(items.map(item => item.value));

    const format_list = (list: t_verilog_instance_item[]) => list.map((item, index) => {
        const comma = index === list.length - 1 ? "" : ",";
        return `${indent}.${item.name.padEnd(name_length)} (${item.value.padEnd(value_length)})${comma}`;
    });

    const lines: string[] = [];
    if (generics.length > 0) {
        lines.push(`${name} # (`, ...format_list(generics), ")", `${name}_inst (`);
    }
    else {
        lines.push(`${name} ${name}_inst (`);
    }
    lines.push(...format_list(ports), ");");

    return lines.join("\n");
}

/**
 * Prefix every line of a text block with the given indentation. Used to embed
 * an instance inside a testbench without breaking the column alignment.
 */
export function prefix_lines(text: string, prefix: string): string {
    return text.split("\n").map(line => prefix + line).join("\n");
}
