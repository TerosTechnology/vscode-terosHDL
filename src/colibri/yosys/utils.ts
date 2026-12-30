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

import * as fs from 'fs';
import * as path_lib from 'path';
import { LANGUAGE } from '../common/general';
import { get_language_from_filepath } from '../utils/file_utils';

export function normalizeNetlist(netlist: any): any {
    try {
        const modules = netlist.modules;
        for (const module in modules) {
            const cells_module = modules[module].cells;
            for (const cell in cells_module) {
                const cell_i = cells_module[cell];
                if (cell_i.port_directions === undefined) {
                    cell_i.port_directions = {};
                    for (const port in cell_i.connections) {
                        cell_i.port_directions[port] = 'input';
                    }
                }
            }
        }
        netlist.modules = modules;
        return netlist;
    }
    catch (e) {
        return netlist;
    }
}


export async function getSvgFromJson(outputYosys: any) {
    outputYosys = normalizeNetlist(outputYosys);
    const netlistsvg = require("netlistsvg");
    const skinPath = path_lib.join(__dirname, "bin", "default.svg");
    const skin = fs.readFileSync(skinPath);


    const config = {
        "hierarchy": {
            "enable": "all",
            "expandLevel": 0,
            "expandModules": {
                "types": [],
                "ids": []
            },
            "colour": ["#e9e9e9"]
        },
        "top": {
            "enable": false,
            "module": ""
        }
    };

    const jsonp =outputYosys;
    try {
        outputYosys = await netlistsvg.render(skin, jsonp, undefined, undefined, config);
    } catch (error) {
        return "";
    }

    return outputYosys;
}

export type t_net_source_info = {
    name: string,
    /** Yosys module of the net */
    module: string,
    file: string,
    line: number
};

export type t_nets_source_info = {
    [bits: string]: t_net_source_info
};

type t_net_candidate = {
    name: string,
    src: string
};

/**
 * The Yosys JSON netlist numbers the bits of every module independently, so the
 * same bit ids can belong to different nets of different modules. The schematic
 * renderer names the net lines of the SVG with the bit ids of the net (class
 * "net_<bit ids>"), therefore the bit ids are renumbered to be unique in the
 * whole netlist before rendering. This way every net line of the SVG maps to a
 * single net.
 */
export function makeBitIdsUnique(netlist: any): void {
    const modules = netlist.modules || {};
    let base = 0;
    for (const module_name of Object.keys(modules)) {
        const module_i = modules[module_name];

        let max_bit = 1;
        let num_constants = 0;
        const visit_bits = (bits: any[]): void => {
            for (const bit of bits || []) {
                if (typeof bit === 'number') {
                    if (bit > max_bit) {
                        max_bit = bit;
                    }
                }
                else {
                    num_constants++;
                }
            }
        };

        const netnames = module_i.netnames || {};
        for (const net_name of Object.keys(netnames)) {
            visit_bits(netnames[net_name].bits);
        }
        const ports = module_i.ports || {};
        for (const port_name of Object.keys(ports)) {
            visit_bits(ports[port_name].bits);
        }
        const cells = module_i.cells || {};
        for (const cell_name of Object.keys(cells)) {
            const connections = cells[cell_name].connections || {};
            for (const port_name of Object.keys(connections)) {
                visit_bits(connections[port_name]);
            }
        }

        const shift_bits = (bits: any[]): any[] => {
            return (bits || []).map((bit) => typeof bit === 'number' ? bit + base : bit);
        };
        for (const net_name of Object.keys(netnames)) {
            netnames[net_name].bits = shift_bits(netnames[net_name].bits);
        }
        for (const port_name of Object.keys(ports)) {
            ports[port_name].bits = shift_bits(ports[port_name].bits);
        }
        for (const cell_name of Object.keys(cells)) {
            const connections = cells[cell_name].connections || {};
            for (const port_name of Object.keys(connections)) {
                connections[port_name] = shift_bits(connections[port_name]);
            }
        }

        // netlistsvg replaces the constant bits of the connections with new bit
        // ids starting at max_bit + 1: reserve room for them to keep the bit ids
        // unique across the modules
        base = base + max_bit + num_constants + 1;
    }
}

/**
 * Get the source location (file and line) of the nets of a Yosys JSON netlist.
 * The result is indexed by the bit ids of the net (e.g. "2,5,6"), which is the
 * name that the schematic renderer gives to the net lines of the SVG. Only the
 * nets with a real name (written in the source code) are included: the
 * auto-generated names (e.g. "$auto$ghdl.cc:862:import_module$2") are not
 * labeled. It must be called after makeBitIdsUnique so the bit ids are unique
 * across the modules.
 */
export function getNetsSourceInfo(netlist: any): t_nets_source_info {
    const nets_info: t_nets_source_info = {};
    const modules = netlist.modules || {};
    for (const module_name of Object.keys(modules)) {
        const module_i = modules[module_name];
        const netnames = module_i.netnames || {};

        // Several netnames can share the same bits (aliases): keep the most
        // representative one (the one with source information first, then the
        // shortest name)
        const best_by_bits: { [bits: string]: t_net_candidate } = {};
        for (const net_name of Object.keys(netnames)) {
            if (!isRealNetName(net_name)) {
                continue;
            }
            const candidate: t_net_candidate = {
                name: net_name,
                src: (netnames[net_name].attributes || {}).src || ''
            };
            const bits = (netnames[net_name].bits || []).join(',');
            const current = best_by_bits[bits];
            if (current === undefined || isBetterNetCandidate(candidate, current)) {
                best_by_bits[bits] = candidate;
            }
        }

        for (const bits of Object.keys(best_by_bits)) {
            nets_info[bits] = netCandidateToInfo(best_by_bits[bits], module_name);
        }

        // The cells can be connected to a part of a net (bus slice). The
        // renderer draws those parts as independent nets, so register them too
        const connection_bits = getConnectionBits(module_i);
        const bit_index = getBitIndex(netnames);
        for (const bits of connection_bits) {
            if (nets_info[bits] !== undefined) {
                continue;
            }
            const slice_info = getNetSliceInfo(bit_index, bits, module_name);
            if (slice_info !== undefined) {
                nets_info[bits] = slice_info;
            }
        }
    }
    return nets_info;
}

/**
 * Parse a Yosys "src" attribute: "<file>:<line>.<column>-<line>.<column>"
 */
export function parseSrcLocation(src: string): { file: string, line: number } {
    const match = /^(.*):(\d+)(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/.exec(src);
    if (match === null) {
        return { file: src, line: 0 };
    }
    return { file: match[1], line: parseInt(match[2]) };
}

function getConnectionBits(module_i: any): string[] {
    const connection_bits: { [bits: string]: boolean } = {};
    const add_bits = (bits: any[]): void => {
        connection_bits[(bits || []).join(',')] = true;
    };
    const ports = module_i.ports || {};
    for (const port_name of Object.keys(ports)) {
        add_bits(ports[port_name].bits);
    }
    const cells = module_i.cells || {};
    for (const cell_name of Object.keys(cells)) {
        const connections = cells[cell_name].connections || {};
        for (const port_name of Object.keys(connections)) {
            add_bits(connections[port_name]);
        }
    }
    return Object.keys(connection_bits);
}

/** Positions of every bit in the nets with a real name */
type t_bit_index = Map<number, { candidate: t_net_candidate, bits: any[], position: number }[]>;

function getBitIndex(netnames: any): t_bit_index {
    const bit_index: t_bit_index = new Map();
    for (const net_name of Object.keys(netnames)) {
        if (!isRealNetName(net_name)) {
            continue;
        }
        const candidate: t_net_candidate = {
            name: net_name,
            src: (netnames[net_name].attributes || {}).src || ''
        };
        const bits: any[] = netnames[net_name].bits || [];
        bits.forEach((bit, position) => {
            if (typeof bit !== 'number') {
                return;
            }
            const positions = bit_index.get(bit);
            if (positions === undefined) {
                bit_index.set(bit, [{ candidate, bits, position }]);
            }
            else {
                positions.push({ candidate, bits, position });
            }
        });
    }
    return bit_index;
}

/**
 * Get the net that has the bits of a slice. The index avoids searching in all the nets of the module: it takes
 * too long in the big designs, and the extension is blocked in the meantime.
 */
function getNetSliceInfo(bit_index: t_bit_index, bits_str: string, module_name: string): t_net_source_info | undefined {
    const bits = bits_str.split(',');
    // The constant bits ("0", "1", "x"...) are not in the index
    const first_bit = bits.findIndex((bit) => /^\d+$/.test(bit) && bit_index.has(Number(bit)));
    if (first_bit < 0) {
        return undefined;
    }

    let best: t_net_candidate | undefined = undefined;
    let slice_start = -1;
    for (const { candidate, bits: net_bits, position } of bit_index.get(Number(bits[first_bit])) || []) {
        const start = position - first_bit;
        if (start < 0 || !bits.every((bit, i) => String(net_bits[start + i]) === bit)) {
            continue;
        }
        if (best === undefined || isBetterNetCandidate(candidate, best)) {
            best = candidate;
            slice_start = start;
        }
    }
    if (best === undefined) {
        return undefined;
    }
    const slice_end = slice_start + bits.length - 1;
    const range = slice_start === slice_end ? `[${slice_start}]` : `[${slice_end}:${slice_start}]`;
    const src = parseSrcLocation(best.src);
    return {
        name: cleanNetName(best.name) + range,
        module: module_name,
        file: src.file,
        line: src.line
    };
}

/**
 * Check if a netname is a real net name (written in the source code) and not
 * an auto-generated name (e.g. "$auto$ghdl.cc:862:import_module$2"). The wires
 * renamed by a Yosys pass keep the original name in a "$0\<name>" alias.
 */
function isRealNetName(name: string): boolean {
    return !name.startsWith('$') || name.startsWith('$0\\');
}

function isBetterNetCandidate(candidate: t_net_candidate, current: t_net_candidate): boolean {
    // "$0\count" is the next value of the register "count". If the net has also a name in the code, for example
    // "next_count" in "count <= next_count", that one is the good name
    const candidate_renamed = candidate.name.startsWith('$');
    const current_renamed = current.name.startsWith('$');
    if (candidate_renamed !== current_renamed) {
        return current_renamed;
    }
    const candidate_src = candidate.src !== '' ? 1 : 0;
    const current_src = current.src !== '' ? 1 : 0;
    if (candidate_src !== current_src) {
        return candidate_src > current_src;
    }
    return candidate.name.length < current.name.length;
}

function netCandidateToInfo(candidate: t_net_candidate, module_name: string): t_net_source_info {
    const src = parseSrcLocation(candidate.src);
    return {
        name: cleanNetName(candidate.name),
        module: module_name,
        file: src.file,
        line: src.line
    };
}

/** The wires renamed by a Yosys pass keep the original name in a "$0\<name>" alias. */
function cleanNetName(name: string): string {
    const renamed = /^\$0\\(.*)$/.exec(name);
    return renamed !== null ? renamed[1] : name;
}

/** Lines of a file that belong to an entity, architecture, module... */
type t_design_unit = {
    /** Name of the entity or module. Empty if the unit has no nets (package, configuration...) */
    module: string,
    is_architecture: boolean,
    language: LANGUAGE,
    file: string,
    first_line: number,
    lines: string[]
};

const vhdl_unit = new RegExp([
    '^\\s*(entity)\\s+(\\w+)\\s*(?:is\\b|$)',
    '^\\s*(architecture)\\s+\\w+\\s+of\\s+(\\w+)\\s*(?:is\\b|$)',
    '^\\s*(?:package|configuration|context)\\s+(?:body\\s+)?\\w+\\s+(?:of\\s+\\w+\\s+)?is\\b(?!\\s+new\\b)'
].join('|'), 'i');
const verilog_unit = /^\s*(?:(?:module|macromodule)\s+(?:(?:automatic|static)\s+)?(\w+)|(?:package|interface|program)\b)/;

function getDesignUnits(source_path: string): t_design_unit[] {
    const language = get_language_from_filepath(source_path);
    const is_vhdl = language === LANGUAGE.VHDL;
    const is_verilog = language === LANGUAGE.VERILOG || language === LANGUAGE.SYSTEMVERILOG;
    if ((!is_vhdl && !is_verilog) || !fs.existsSync(source_path)) {
        return [];
    }

    const units: t_design_unit[] = [];
    fs.readFileSync(source_path, 'utf-8').split(/\r?\n/).forEach((text, index) => {
        const line = text.replace(is_vhdl ? /--.*$/ : /\/\/.*$/, '');
        const match = (is_vhdl ? vhdl_unit : verilog_unit).exec(line);
        if (match !== null) {
            units.push({
                module: (is_vhdl ? match[2] || match[4] : match[1]) || '',
                is_architecture: is_vhdl && match[3] !== undefined,
                language: language,
                file: source_path,
                first_line: index + 1,
                lines: []
            });
        }
        units[units.length - 1]?.lines.push(line);
    });
    return units;
}

/**
 * Get the entity or module of a Yosys module. The names can be different:
 *   - GHDL uses lower case and adds the generics to the name ("counter_8_11f6ad8e...").
 *   - Yosys adds the parameters to the name ("$paramod\\counter\\WIDTH=s32'...").
 */
function getUnitsOfModule(units: t_design_unit[], module_name: string): t_design_unit[] {
    const yosys_name = module_name.replace(/^\\/, '');
    const verilog_names = yosys_name.startsWith('$paramod') ? yosys_name.split('\\') : [yosys_name];
    const vhdl_name = yosys_name.toLowerCase();

    const matches = units.filter((unit) => {
        if (unit.module === '') {
            return false;
        }
        if (unit.language !== LANGUAGE.VHDL) {
            return verilog_names.includes(unit.module);
        }
        return vhdl_name === unit.module.toLowerCase() || vhdl_name.startsWith(unit.module.toLowerCase() + '_');
    });
    // "fifo_ctrl_8" is the entity "fifo_ctrl", not "fifo"
    const length = Math.max(...matches.map((unit) => unit.module.length));
    return matches.filter((unit) => unit.module.length === length);
}

/**
 * Search the declaration of a net in HDL source files. Used as a fallback when
 * the netlist does not have the source location of the net (e.g. VHDL
 * netlists). It only searches in the entity or module of the net, because other
 * ones can have a net with the same name. If it is not clear which one is the
 * good one, it returns undefined.
 */
export function findNetInSources(net_name: string, module_name: string,
    source_paths: string[]): { file: string, line: number } | undefined {
    // The name of the net can have a bit range (e.g. "count[7:0]")
    const base_name = net_name.replace(/\[.*$/, '');
    if (base_name === '') {
        return undefined;
    }

    const units = getUnitsOfModule(source_paths.flatMap(getDesignUnits), module_name);
    if (units.filter((unit) => !unit.is_architecture).length !== 1) {
        return undefined;
    }

    const name = `(?<![\\w$])${escapeRegExp(base_name)}(?![\\w$])`;
    const declarations = {
        vhdl: [`\\bsignal\\b[^;:]*${name}`, `${name}\\s*(?:,[\\w\\s,]*)?:(?!=)`],
        verilog: [`\\b(?:input|output|inout|wire|reg|logic)\\b[^;]*${name}`]
    };
    const patterns = [...(units[0].language === LANGUAGE.VHDL ? declarations.vhdl : declarations.verilog),
        // Any other line with the net
        name];

    for (const pattern of patterns) {
        const found: { is_architecture: boolean, file: string, line: number }[] = [];
        for (const unit of units) {
            const regexp = new RegExp(pattern, unit.language === LANGUAGE.VHDL ? 'i' : '');
            const index = unit.lines.findIndex((line) => regexp.test(line));
            if (index >= 0) {
                found.push({ is_architecture: unit.is_architecture, file: unit.file, line: unit.first_line + index });
            }
        }
        // The ports are in the entity. An entity can have several architectures with the same signals
        const declaration = found.find((element) => !element.is_architecture);
        const result = declaration || (found.length === 1 ? found[0] : undefined);
        if (result !== undefined) {
            return { file: result.file, line: result.line };
        }
        if (found.length > 1) {
            return undefined;
        }
    }
    return undefined;
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}