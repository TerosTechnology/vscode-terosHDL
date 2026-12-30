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

export function remove_break_line(str: string) {
    const str_out = str.replace(/(\r\n|\n|\r)/gm, " ");
    return str_out;
}

export function remove_comments(str: string) {
    const str_split = str.split('\n');
    let str_not_comments = '';
    for (let i = 0; i < str_split.length; i++) {
        let element = str_split[i];
        element = element.trim();
        if (element[0] !== '-' && element[1] !== '-') {
            str_not_comments += element + '\n';
        }
    }
    return str_not_comments;
}

export function get_identifier_of_list(p: any) {
    const break_p = false;
    const identifiers = [];
    const cursor = p.walk();

    cursor.gotoFirstChild();
    do {
        if (cursor.nodeType === 'identifier') {
            identifiers.push(cursor.nodeText);
        }
    }
    while (cursor.gotoNextSibling() === true && break_p === false);
    return identifiers;
}

/** Get the elements of a type. They can be inside a design unit or at the top of the file */
function get_file_elements(root: any, type: string): any[] {
    const elements: any[] = [];
    for (const child of root.children) {
        const candidates = child.type === 'design_unit' ? child.children : [child];
        elements.push(...candidates.filter((candidate: any) => candidate.type === type));
    }
    return elements;
}

/** Get the first entity of the file. There can be packages before it */
export function get_entity(root: any) {
    return get_file_elements(root, 'entity_declaration')[0];
}

/** Get the architectures of the first entity of the file */
export function get_architectures(root: any): any[] {
    const architectures = get_file_elements(root, 'architecture_body');
    const entity_name = get_entity(root)?.childForFieldName('name')?.text.toLowerCase();
    const entity_architectures = architectures.filter(architecture =>
        architecture.childForFieldName('entity')?.text.toLowerCase() === entity_name);
    return entity_architectures.length > 0 ? entity_architectures : architectures;
}
