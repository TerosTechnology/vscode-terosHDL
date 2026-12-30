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

import { Paser_fsm_vhdl } from "./fsm";
import { Parser_base } from "../parser";
import { Hdl_element } from "../common";
import { Ts_base_parser } from "../ts_base_parser";
import * as elements_hdl from "./elements";
import { get_architectures, get_entity } from "./utils";
import { LANGUAGE } from "../../common/general";
import * as common_hdl from "../common";
import * as Parser from "web-tree-sitter";
import { get_comment_text, getVhdlWasm } from '../utils';

const SUBPROGRAMS = ['function_body', 'function_declaration', 'procedure_body', 'procedure_declaration',
    'subprogram_body', 'subprogram_declaration'];

export class Vhdl_parser extends Ts_base_parser implements Parser_base {
    comment_symbol = "";
    loaded = false;
    code = "";
    parser: any;
    tree: any;
    fsm_parser: any;

    constructor() {
        super();
    }

    public async init() {
        try {
            if (this.loaded !== true) {
                await Parser.init();
                this.parser = new Parser();
                const lang = await Parser.Language.load(getVhdlWasm());
                this.parser.setLanguage(lang);
                this.loaded = true;
                this.fsm_parser = new Paser_fsm_vhdl(this.comment_symbol, this.parser);
            }
        }
        // eslint-disable-next-line no-empty
        catch (e) { }
    }

    async get_svg_sm(code: string, symbol: string) {
        return this.fsm_parser.get_svg_sm(code, symbol);
    }

    public get_all(code: string, comment_symbol: string): Hdl_element {
        this.comment_symbol = comment_symbol;
        let hdl_element = new Hdl_element(LANGUAGE.VHDL, common_hdl.TYPE_HDL_ELEMENT.ENTITY);

        if (this.loaded === false) {
            hdl_element.error_state = true;
            return hdl_element;
        }

        const check: boolean = this.get_entity_file(code, hdl_element);

        if (check === false) {
            hdl_element = new Hdl_element(LANGUAGE.VHDL, common_hdl.TYPE_HDL_ELEMENT.PACKAGE);
            this.get_package_file(code, hdl_element);
        }
        return hdl_element;
    }

    //**************************************************************************
    //**************************************************************************
    // Common
    //**************************************************************************
    //**************************************************************************
    private parse(code: string) {
        if (this.code !== code) {
            this.tree = this.parser.parse(code);
            this.code = code;
        }
        return this.tree;
    }

    private get_entity_file(code: string, hdl_element: Hdl_element): boolean {
        try {
            this.get_entity_declaration(code, hdl_element);
            this.get_declaration_elements('arch', code, hdl_element);
            this.get_architecture_body_elements(code, hdl_element);
            if (hdl_element.name !== '') {
                return true;
            }
            else {
                return false;
            }
        }
        catch (e) { return false; }
    }

    //**************************************************************************
    //**************************************************************************
    // Entity
    //**************************************************************************
    //**************************************************************************
    private get_entity_declaration(code: string, hdl_element: Hdl_element) {
        const tree = this.parse(code);
        let entity_name = '';

        const description = this.get_entity_declaration_description(code);

        type Entity_declaration = {
            generics: common_hdl.Port_hdl[];
            ports: common_hdl.Port_hdl[];
        }

        let result: Entity_declaration = {
            generics: [],
            ports: []
        };

        const entity = get_entity(tree.rootNode);
        for (const node of entity === undefined ? [] : entity.children) {
            if (node.type === 'identifier') {
                entity_name = node.text;
            }
            else if (node.type === 'entity_header') {
                result = elements_hdl.get_generics_and_ports(node, this.comment_symbol);
            }
        }

        hdl_element.name = entity_name;
        hdl_element.description = description;

        result.generics.forEach(element => {
            hdl_element.add_generic(element);
        });
        result.ports.forEach(element => {
            hdl_element.add_port(element);
        });
    }

    private get_entity_declaration_description(code: string) {
        const tree = this.parse(code);

        let entity_description = '';
        for (const node of tree.rootNode.children) {
            const elements = node.type === 'design_unit' ? node.children : [node];
            for (const element of elements) {
                if (element.type === 'comment') {
                    entity_description += this.get_comment(element.text, false);
                }
            }
            if (elements.some((element: any) => element.type === 'entity_declaration')) {
                break;
            }
            if (node.type !== 'comment') {
                // The comments are of other element, like a package
                entity_description = '';
            }
        }
        return entity_description;
    }

    //**************************************************************************
    //**************************************************************************
    // Body
    //**************************************************************************
    //**************************************************************************
    private get_architecture_body_elements(code: string, hdl_element: Hdl_element) {
        try {
            const arch_body = this.get_architecture_body(code);
            const cursor = arch_body.declaration.walk();
            let comments = arch_body.comment;

            cursor.gotoFirstChild();
            do {
                if (cursor.nodeType === 'component_instantiation_statement') {
                    const elements: common_hdl.Instantiation_hdl[] =
                        elements_hdl.get_instantiation(cursor.currentNode());
                    for (let i = 0; i < elements.length; ++i) {
                        elements[i].info.description = comments;
                        hdl_element.add_instantiation(elements[i]);
                    }
                    comments = '';
                }
                else if (cursor.nodeType === 'process_statement') {
                    this.get_process_subprograms(cursor.currentNode(), hdl_element);
                    const elements: common_hdl.Process_hdl[] = elements_hdl.get_process(cursor.currentNode());
                    for (let i = 0; i < elements.length; ++i) {
                        elements[i].info.description = comments.replace(/fsm_extract/g, '');
                        hdl_element.add_process(elements[i]);
                    }
                    comments = '';
                }
                else if (cursor.nodeType === 'comment') {
                    comments += this.get_comment(cursor.nodeText);
                }
                else {
                    comments = '';
                }
            }
            while (cursor.gotoNextSibling() !== false);
        }
        // eslint-disable-next-line no-empty
        catch (e) { }
    }

    /** Get the functions and procedures of a process, it is usual in a testbench */
    private get_process_subprograms(process: any, hdl_element: Hdl_element) {
        let comments = '';
        let last_line = -1;
        let last_element: common_hdl.Function_hdl | undefined = undefined;
        const declarations = process.children.flatMap((node: any) =>
            node.type === 'declarative_part' ? node.children : [node]);
        for (const node of declarations) {
            if (node.type === 'comment') {
                const comment = this.get_comment(node.text, false);
                if (node.startPosition.row !== last_line) {
                    comments += comment;
                }
                else if (last_element !== undefined && comment !== '') {
                    (last_element as common_hdl.Function_hdl).info.description = comment;
                }
                continue;
            }
            last_line = node.endPosition.row;
            last_element = undefined;
            if (SUBPROGRAMS.includes(node.type)) {
                last_element = elements_hdl.get_function_body(node)[0];
                last_element.info.description = comments;
                hdl_element.add_function(last_element);
            }
            comments = '';
        }
    }

    private get_architecture_body(code: string) {
        const tree = this.parse(code);

        let description = "";
        const architecture = get_architectures(tree.rootNode)[0];
        for (const node of architecture === undefined ? [] : architecture.children) {
            if (node.type === 'concurrent_statement_part') {
                return { "declaration": node, "comment": description };
            }
            description = node.type === 'comment' ? description + this.get_comment(node.text) : "";
        }
        return { "declaration": undefined, "comment": description };
    }

    //**************************************************************************
    //**************************************************************************
    // Architecture
    //**************************************************************************
    //**************************************************************************
    private get_declaration_elements(type: string, code: string, hdl_element: Hdl_element) {
        let top_declaration;
        if (type === 'arch') {
            top_declaration = this.get_architecture_declaration(code);
        }
        else {
            top_declaration = this.get_package_top_declaration(code);
        }
        const types_array: common_hdl.Type_hdl[] = [];
        const signals_array: common_hdl.Signal_hdl[] = [];
        const constants_array: common_hdl.Constant_hdl[] = [];
        const functions_array: common_hdl.Function_hdl[] = [];

        if (top_declaration.declaration === undefined) {
            return;
        }

        const cursor = top_declaration.declaration.walk();
        let comments = top_declaration.comment_init;
        // The comment of the last declaration is out of the declarative part
        const end_comments = top_declaration.end_comments;

        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'full_type_declaration') {
                const elements: common_hdl.Type_hdl[] = elements_hdl.get_full_type_declaration(cursor.currentNode());
                for (let i = 0; i < elements.length; ++i) {
                    elements[i].info.description = end_comments[elements[i].info.position.line] || comments;
                    types_array.push(elements[i]);
                }
                comments = '';
            }
            else if (cursor.nodeType === 'signal_declaration') {
                const elements: common_hdl.Signal_hdl[] = elements_hdl.get_signal_declaration(cursor.currentNode());
                for (let i = 0; i < elements.length; ++i) {
                    elements[i].info.description = end_comments[elements[i].info.position.line] || comments;
                    signals_array.push(elements[i]);
                }
                comments = '';
            }
            else if (SUBPROGRAMS.includes(cursor.nodeType)) {
                const elements: common_hdl.Function_hdl[] = elements_hdl.get_function_body(cursor.currentNode());
                for (let i = 0; i < elements.length; ++i) {
                    elements[i].info.description = end_comments[elements[i].info.position.line] || comments;
                    functions_array.push(elements[i]);
                }
                comments = '';
            }
            else if (cursor.nodeType === 'constant_declaration') {
                const elements: common_hdl.Constant_hdl[] = elements_hdl.get_constant_declaration(cursor.currentNode());
                for (let i = 0; i < elements.length; ++i) {
                    elements[i].info.description = end_comments[elements[i].info.position.line] || comments;
                    constants_array.push(elements[i]);
                }
                comments = '';
            }
            else if (cursor.nodeType === 'comment') {
                let txt_comment = get_comment_text(cursor.nodeText);
                if (txt_comment.charAt(txt_comment.length - 1) === '\n'
                    || txt_comment.charAt(txt_comment.length - 1) === '\r') {
                    txt_comment = txt_comment.slice(0, -1);
                }

                const comment_line = cursor.startPosition.row;
                if (txt_comment[0] === this.comment_symbol || this.comment_symbol === '') {
                    if (this.comment_symbol !== '') {
                        txt_comment = txt_comment.slice(1);
                    }

                    let check = false;
                    //Types
                    for (let i = 0; i < types_array.length; ++i) {
                        if (comment_line === types_array[i].info.position.line) {
                            types_array[i].info.description = txt_comment;
                            check = true;
                        }
                    }
                    //Signals
                    for (let i = 0; i < signals_array.length; ++i) {
                        if (comment_line === signals_array[i].info.position.line) {
                            signals_array[i].info.description = txt_comment;
                            check = true;
                        }
                    }
                    //Constants
                    for (let i = 0; i < constants_array.length; ++i) {
                        if (comment_line === constants_array[i].info.position.line) {
                            constants_array[i].info.description = txt_comment;
                            check = true;
                        }
                    }
                    //Functions
                    for (let i = 0; i < functions_array.length; ++i) {
                        if (comment_line === functions_array[i].info.position.line) {
                            functions_array[i].info.description = txt_comment;
                            check = true;
                        }
                    }
                    if (check === false) {
                        comments += txt_comment + "\n";
                    }
                }
                else {
                    comments = '';
                }
            }
            else {
                comments = '';
            }
        }
        while (cursor.gotoNextSibling() !== false);

        types_array.forEach(element => {
            hdl_element.add_type(element);
        });

        signals_array.forEach(element => {
            hdl_element.add_signal(element);
        });

        constants_array.forEach(element => {
            hdl_element.add_constant(element);
        });

        functions_array.forEach(element => {
            hdl_element.add_function(element);
        });
    }

    private get_architecture_declaration(code: string) {
        const tree = this.parse(code);

        let comment_init = "";
        const end_comments: { [line: number]: string } = {};
        let arch_declaration = undefined;

        const architecture = get_architectures(tree.rootNode)[0];
        for (const node of architecture === undefined ? [] : architecture.children) {
            if (node.type === 'declarative_part') {
                arch_declaration = arch_declaration || node;
            }
            else if (node.type === 'comment' && arch_declaration === undefined) {
                comment_init += this.get_comment(node.text);
            }
            else if (node.type === 'comment') {
                end_comments[node.startPosition.row] = this.get_comment(node.text);
            }
        }
        return { "declaration": arch_declaration, "comment_init": comment_init, "end_comments": end_comments };
    }

    //**************************************************************************
    //**************************************************************************
    // Package
    //**************************************************************************
    //**************************************************************************
    get_package_file(code: string, hdl_element: Hdl_element) {
        try {
            this.get_package_declaration(code, hdl_element);
            this.get_declaration_elements('package', code, hdl_element);
            return true;
        }
        catch (e) { return false; }
    }

    get_package_declaration(code: string, hdl_element: Hdl_element) {
        const tree = this.parse(code);

        let description = '';
        let name = '';

        let break_p = false;
        const cursor = tree.walk();
        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'design_unit') {
                cursor.gotoFirstChild();
                do {
                    if (cursor.nodeType === 'package_declaration') {
                        cursor.gotoFirstChild();
                        do {
                            if (cursor.nodeType === 'identifier') {
                                name = cursor.nodeText;
                                break_p = true;
                            }
                        }
                        while (cursor.gotoNextSibling() === true && break_p === false);
                    }
                    else if (cursor.nodeType === 'comment') {
                        description += this.get_comment(cursor.nodeText, false);
                    }
                    else {
                        // description = '';
                    }
                }
                while (cursor.gotoNextSibling() === true && break_p === false);
            }
            else if (cursor.nodeType === 'package_declaration') {
                cursor.gotoFirstChild();
                do {
                    if (cursor.nodeType === 'identifier') {
                        name = cursor.nodeText;
                        break_p = true;
                    }
                }
                while (cursor.gotoNextSibling() === true && break_p === false);
            }
            else if (cursor.nodeType === 'comment') {
                description += this.get_comment(cursor.nodeText, false);
            }
            else {
                // description = '';
            }
        }
        while (cursor.gotoNextSibling() === true && break_p === false);

        hdl_element.name = name;
        hdl_element.description = description;
    }

    get_package_top_declaration(code: string) {
        const tree = this.parse(code);

        let comment_init = "";
        const end_comments: { [line: number]: string } = {};

        let is_init = true;

        let declaration = undefined;
        let description = "";

        let break_p = false;
        const cursor = tree.walk();
        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'design_unit') {
                cursor.gotoFirstChild();
                do {
                    if (cursor.nodeType === 'package_declaration') {
                        cursor.gotoFirstChild();
                        do {
                            if (cursor.nodeType === 'declarative_part') {
                                declaration = cursor.currentNode();
                                break_p = true;
                            }
                            else if (cursor.nodeType === 'comment') {
                                description += this.get_comment(cursor.nodeText);
                                if (break_p === true) {
                                    end_comments[cursor.startPosition.row] = this.get_comment(cursor.nodeText);
                                }
                            }

                            if (cursor.nodeType !== 'comment') {
                                if (is_init === true && break_p === true){
                                    comment_init = description;
                                    is_init = false;
                                    description = "";
                                }
                            }
                        }
                        while (cursor.gotoNextSibling() === true);
                    }
                }
                while (cursor.gotoNextSibling() === true && break_p === false);
            }
            else if (cursor.nodeType === 'package_declaration') {
                cursor.gotoFirstChild();
                do {
                    if (cursor.nodeType === 'declarative_part') {
                        if (break_p === false){
                            declaration = cursor.currentNode();
                        }
                        break_p = true;
                    }
                    else if (cursor.nodeType === 'comment') {
                        description += this.get_comment(cursor.nodeText);
                        if (break_p === true) {
                            end_comments[cursor.startPosition.row] = this.get_comment(cursor.nodeText);
                        }
                    }

                    if (cursor.nodeType !== 'comment') {
                        if (is_init === true && break_p === true){
                            comment_init = description;
                            is_init = false;
                            description = "";
                        }
                    }
                }
                while (cursor.gotoNextSibling() === true);
            }
        }
        while (cursor.gotoNextSibling() === true && break_p === false);
        return {
            "declaration": declaration, "comment_init": comment_init,
            "end_comments": end_comments
        };
    }
}

