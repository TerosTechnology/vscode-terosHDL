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

import * as common_documenter from "./common";
import * as translator_lib from "./translator";
import * as md from "./markdown_table";
const showdown = require('showdown');

const CODE_BLOCK_REGEX = /(```[\s\S]*?```)/;

type t_block = { is_list: boolean, lines: string[] };

/**
 * Split a text in blocks of normal text and unordered lists. A list needs at least 2 items.
 * The items keep the indentation, relative to the first item, to support nested lists.
 */
function split_unordered_lists(text: string): t_block[] {
    const blocks: t_block[] = [];
    const add_text = (line: string) => {
        const last = blocks[blocks.length - 1];
        if (last !== undefined && !last.is_list) {
            last.lines.push(line);
        }
        else {
            blocks.push({ is_list: false, lines: [line] });
        }
    };

    const lines = text.split('\n');
    let i = 0;
    while (i < lines.length) {
        const items: string[] = [];
        let first_indent = 0;
        let item_indent = 0;
        let j = i;
        for (; j < lines.length; j++) {
            const item = lines[j].trimEnd().match(/^(\s*)[*-]\s+(\S.*)$/);
            if (item) {
                if (items.length === 0) {
                    first_indent = item[1].length;
                }
                item_indent = item[1].length;
                const indent = Math.max(0, item_indent - first_indent);
                items.push(' '.repeat(indent) + '* ' + item[2].trim());
            }
            else if (items.length > 0 && lines[j].trim() !== '' && lines[j].search(/\S/) > item_indent) {
                // Line with more indentation than the item, it is the continuation
                items[items.length - 1] += ' ' + lines[j].trim();
            }
            else {
                break;
            }
        }

        if (items.length >= 2) {
            blocks.push({ is_list: true, lines: items });
            i = j;
        }
        else {
            add_text(lines[i]);
            i++;
        }
    }
    return blocks;
}

/**
 * Convert the unordered lists of a comment (- or *) to markdown. The code blocks are not modified.
 * @param description The description text to process
 * @returns The description with the lists separated from the text
 */
export function convert_unordered_lists_to_markdown(description: string): string {
    if (!description) {
        return "";
    }

    const convert_text = (text: string) => {
        const result: string[] = [];
        const blocks = split_unordered_lists(text);
        blocks.forEach((block, index) => {
            if (block.is_list && result.length > 0 && result[result.length - 1].trim() !== '') {
                result.push('');
            }
            result.push(...block.lines);
            if (block.is_list && index < blocks.length - 1) {
                result.push('');
            }
        });
        return result.join('\n');
    };

    return description.split(CODE_BLOCK_REGEX)
        .map(section => section.startsWith('```') ? section : convert_text(section))
        .join('');
}

/**
 * Convert the unordered lists to lines with bullets. Markdown lists don't work inside a table.
 */
function convert_unordered_lists_to_lines(description: string): string {
    const convert_text = (text: string) => {
        const blocks = split_unordered_lists(text);
        return blocks.map((block, index) => {
            if (block.is_list) {
                const start = index > 0 ? '<br>' : '';
                const end = index < blocks.length - 1 ? '<br>' : '';
                return start + block.lines.map(line => line.trim().replace('* ', '• ')).join('<br>') + end;
            }
            let content = block.lines.join('\n');
            content = index > 0 ? content.trimStart() : content;
            return index < blocks.length - 1 ? content.trimEnd() : content;
        }).join('');
    };

    return description.split(CODE_BLOCK_REGEX)
        .map(section => section.startsWith('```') ? section : convert_text(section))
        .join('');
}

/**
 * Remove the break lines of a description
 */
export function flatten_description(description: string): string {
    if(!description){
        return "";
    }
    let desc_inst = description.replace(/\n\s*\n/g, '<br> ');
    desc_inst = desc_inst.replace(/\n/g, ' ');
    desc_inst = desc_inst.replace(/<br \/>/g, ' ');
    return desc_inst;
}

/**
 * Normalize a description to use it inside a table
 */
export function normalize_description(description: string): string {
    if(!description){
        return "";
    }
    return flatten_description(convert_unordered_lists_to_lines(description));
}

export function normalize_description_markdown(description: string): string {
    if(!description){
        return "";
    }
    const sections = description.split(/(```[\s\S]*?```)/);
  
    for (let i = 0; i < sections.length; i++) {
      if (!sections[i].startsWith('```')) {
        sections[i] = sections[i].replace(/\n\n/g, 'teroshdl_new_line_tag');
        // sections[i] = sections[i].replace(/\n/g, ' ');
        sections[i] = sections[i].replace(/teroshdl_new_line_tag/g, '\n\n');
      }
    }
  
    return sections.join('\n');
}

export function get_table_with_title(items: any, title: string, header: string[], keys: string[],
    translator: translator_lib.Translator,
    output_type: common_documenter.doc_output_type) {

    const converter = new showdown.Converter({ tables: true, ghCodeBlocks: true });
    converter.setFlavor('github');

    let doc_markdown = '';
    let doc_html = '';

    if (items.length === 0) {
        return '';
    }

    // Title
    let doc_raw = `## ${translator.get_str(title)}\n\n`;
    doc_markdown += doc_raw;
    doc_html += converter.makeHtml(doc_raw);

    // Parameters
    const table = [];
    table.push(header);

    for (const item of items) {
        const value_to_table = [];
        for (const key of keys) {
            if (key === 'name') {
                value_to_table.push(item.info.name);
            }
            else if (key === 'description') {
                value_to_table.push(item.info.description);
            }
            else {
                value_to_table.push(item[key]);
            }
        }

        table.push(value_to_table);
        doc_raw = md.get_table(table, undefined) + '\n';

    }
    doc_markdown += doc_raw;
    doc_html += converter.makeHtml(doc_raw);
    if (output_type === common_documenter.doc_output_type.MARKDOWN) {
        return doc_markdown;
    }
    else {
        return doc_html;
    }
}