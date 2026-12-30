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

import { get_comment_text } from "../utils";

export function search_multiple_in_tree(element: any, matching_title: string) {
    const arr_match: any[] = [];
    function recursive_searchTree(element: any, matching_title: string): any {
        const type = element.type;
        if (type === matching_title) {
            arr_match.push(element);
        } else if (element !== undefined) {
            let result = undefined;
            for (let i = 0; result === undefined && i < element.childCount; i++) {
                result = recursive_searchTree(element.child(i), matching_title);
            }
            return result;
        }
        return undefined;
    }
    recursive_searchTree(element, matching_title);
    return arr_match;
}

export function get_item_from_childs(p: any, type: string) {
    if (p === undefined) {
        return undefined;
    }
    let item = undefined;
    const cursor = p.walk();
    let break_p = false;
    cursor.gotoFirstChild();
    do {
        if (cursor.nodeType === type) {
            item = cursor.currentNode();
            break_p = true;
        }
    }
    while (cursor.gotoNextSibling() === true && break_p === false);
    return item;
}

export function extract_data(node: any, lines: string[]) {
    const start = node.startPosition;
    const end = node.endPosition;
    if (start.row === end.row) {
        return lines[start.row].substring(start.column, end.column);
    }
    return [
        lines[start.row].substring(start.column),
        ...lines.slice(start.row + 1, end.row),
        lines[end.row].substring(0, end.column)
    ].join('\n');
}

// Comments and strings, they are never modified
const COMMENT_OR_STRING = '\\/\\/[^\\n]*|\\/\\*[^]*?\\*\\/|"(?:\\\\[^]|[^"\\\\])*"';
// The grammar doesn't support these functions in a constant expression
const CONSTANT_FUNCTIONS = ['clog2', 'bits', 'size', 'ceil', 'floor', 'pow', 'sqrt', 'ln', 'log10', 'rtoi', 'itor'];

/** Get the position after the bracket that closes the first one */
function get_closing_position(code: string, position: number): number {
    const regex = new RegExp(`${COMMENT_OR_STRING}|[(){}]`, 'g');
    regex.lastIndex = position;
    let level = 0;
    for (let match = regex.exec(code); match !== null; match = regex.exec(code)) {
        if (match[0] === '(' || match[0] === '{') {
            ++level;
        }
        else if (match[0] === ')' || match[0] === '}') {
            --level;
        }
        if (level === 0) {
            return regex.lastIndex;
        }
    }
    return -1;
}

/**
 * Replace the expressions that the grammar doesn't support with "(0   )". The positions are the same:
 *  - System functions: $clog2(DEPTH)
 *  - Assignment patterns: '{a: 1, b: 2} or name_t'{a: 1, b: 2}
 */
function mask_unsupported_code(code: string): string {
    const function_regex = `\\$(?:${CONSTANT_FUNCTIONS.join('|')})\\s*(?=\\()`;
    const pattern_regex = "[\\w$:]*'(?=\\{)";
    const regex = new RegExp(`${COMMENT_OR_STRING}|(${function_regex}|${pattern_regex})`, 'g');
    let result = '';
    let last = 0;
    for (let match = regex.exec(code); match !== null; match = regex.exec(code)) {
        if (match[1] === undefined) {
            continue;
        }
        const end = get_closing_position(code, regex.lastIndex);
        if (end === -1) {
            break;
        }
        const content = code.substring(match.index + 2, end - 1).replace(/[^\r\n]/g, ' ');
        result += code.substring(last, match.index) + '(0' + content + ')';
        last = end;
        regex.lastIndex = end;
    }
    return result + code.substring(last);
}

/** Parse the code without the unsupported expressions. The text of the nodes is always the original one */
export function parse_code(parser: any, code: string) {
    let text = mask_unsupported_code(code);
    const tree = parser.parse((start: number, _position: any, end?: number) => text.slice(start, end));
    text = code;
    return tree;
}

export function set_description_to_array(arr: any, txt: string, general_comments: any, comment_symbol: string) {
    for (let i = 0; i < arr.length; ++i) {
        const position = arr[i].info.position.line;
        const comment_candidate = general_comments[position];
        if (comment_candidate !== undefined) {
            const result = check_comment(comment_candidate, comment_symbol);
            if (result.check === true) {
                arr[i].info.description = result.comment;
            }
        }
        if (arr[i].info.description === '') {
            arr[i].info.description = txt;
        }
    }
    return arr;
}

export function set_description_to_array_port(arr: any, txt: string, general_comments: any, comment_symbol: string) {
    for (let i = 0; i < arr.length; ++i) {
        const position = arr[i].info.position.line;
        const comment_candidate = general_comments[position];
        if (comment_candidate !== undefined) {
            const result = check_comment(comment_candidate, comment_symbol);
            if (result.check === true) {
                arr[i].info.description = result.comment;
                arr[i].inline_comment = result.comment;
            }
        }
        if (arr[i].info.description === '') {
            arr[i].info.description = txt;
        }
        arr[i].over_comment = txt;
    }
    return arr;
}

function check_comment(comment: string, comment_symbol: string) {
    let check = false;
    let result = '';
    comment = get_comment_text(comment);
    if (comment_symbol === '') {
        result = comment.trim() + '\n';
        check = true;
    } else if (comment[0] === comment_symbol) {
        result = comment.slice(1).trim() + '\n';
        check = true;
    }
    return { check: check, comment: result };
}

export function get_comment_with_break(comment: any, comment_symbol: string) {
    if (comment === undefined) {
        return '';
    }
    const txt_comment = get_comment_text(comment);
    if (comment_symbol === '') {
        return txt_comment + '\n';
    }
    else if (txt_comment[0] === comment_symbol) {
        return txt_comment.slice(1) + '\n';
    }
    return '';
}

export function get_comments(tree: any, lines: any) {
    const item = [];
    const inputs = search_multiple_in_tree(tree, 'comment');
    for (let x = 0; x < inputs.length; ++x) {
        item[inputs[x].startPosition.row] = extract_data(inputs[x], lines);
    }
    return item;
}