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

import { Parser_fsm_base } from "../fsm_base_parser";
import * as Parser from "web-tree-sitter";
import { getVerilogWasmPath } from "../utils";
import { parse_code } from "./utils";

/**
 * Get the values of an expression with conditional operators and the condition of each one:
 * a ? B : C -> B (a), C (not (a))
 */
function get_expression_options(expression: string): { value: string, condition: string }[] {
    const text = expression.trim();
    let level = 0;
    let question = -1;
    let nested = 0;
    let in_brackets = text.startsWith('(');
    for (let i = 0; i < text.length; ++i) {
        const character = text[i];
        if ('([{'.includes(character)) {
            ++level;
        }
        else if (')]}'.includes(character)) {
            --level;
            if (level === 0 && i < text.length - 1) {
                in_brackets = false;
            }
            else if (level === 0 && in_brackets) {
                // (a ? B : C)
                const options = get_expression_options(text.slice(1, -1));
                return options.length > 1 ? options : [{ value: text, condition: '' }];
            }
        }
        else if (level !== 0) {
            continue;
        }
        else if (character === '?') {
            nested += question === -1 ? 0 : 1;
            question = question === -1 ? i : question;
        }
        else if (character === ':' && text[i + 1] === ':') {
            // package::name
            ++i;
        }
        else if (character === ':' && question !== -1 && nested > 0) {
            --nested;
        }
        else if (character === ':' && question !== -1) {
            const condition = text.slice(0, question).trim();
            const add_condition = (code: string, new_condition: string) =>
                get_expression_options(code).map(option => ({
                    value: option.value,
                    condition: [new_condition, option.condition].filter(Boolean).join('\n')
                }));
            return [
                ...add_condition(text.slice(question + 1, i), condition),
                ...add_condition(text.slice(i + 1), `not (${condition})`)
            ];
        }
    }
    return [{ value: text, condition: '' }];
}

export class Paser_fsm_verilog extends Parser_fsm_base {
    private parser: any;
    private loaded_wasm = false;

    constructor(comment_symbol: string, parser: any) {
        super();
        this.set_symbol(comment_symbol);
        if (parser !== undefined) {
            this.parser = parser;
            this.loaded_wasm = true;
        }
    }

    set_comment_symbol(comment_symbol: string) {
        this.set_symbol(comment_symbol);
    }

    async init() {
        if (this.loaded_wasm !== true) {
            try {
                await Parser.init();
                this.parser = new Parser();
                const lang = await Parser.Language.load(getVerilogWasmPath());

                this.parser.setLanguage(lang);
                this.loaded_wasm = true;
            }
            // eslint-disable-next-line no-empty
            catch (e) { }
        }
    }

    async get_svg_sm(code: string, comment_symbol: string) {
        this.set_symbol(comment_symbol);
        let process;
        try {
            const tree = parse_code(this.parser, code);
            process = this.get_process(tree);
        }
        catch (e) {
            return { 'svg': [], 'stm': [] };
        }
        const stm = [];
        const svg = [];
        for (let i = 0; i < process.length; ++i) {
            let states;
            try {
                states = this.get_process_info(process[i]);
            }
            catch (e) {
                states = undefined;
            }
            if (states !== undefined) {
                for (let j = 0; j < states.length; ++j) {
                    if (this.check_stm(states[j]) === true) {
                        const svg_tmp = this.json_to_svg(states[j]);
                        if (svg_tmp === undefined) {
                            continue;
                        }
                        stm.push(states[j]);
                        const stm_tmp = {
                            'image': svg_tmp,
                            'description': states[j].description
                        };
                        svg.push(stm_tmp);
                    }
                }
            }
        }
        return { 'svg': svg, 'structure': stm };
    }

    get_process(tree: any) {
        const process_array = [];
        const arch_body = this.get_architecture_body(tree);
        const cursor = arch_body.walk();
        let comments = '';
        // Process
        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'module_or_generate_item') {
                cursor.gotoFirstChild();
                do {
                    if (cursor.nodeType === 'always_construct') {
                        const process = {
                            'code': this.get_deep_process(cursor.currentNode()),
                            'comments': comments.trim()
                        };
                        process_array.push(process);
                        comments = '';
                    }
                    else {
                        comments = '';
                    }
                }
                while (cursor.gotoNextSibling() !== false);
                cursor.gotoParent();
            }
            else if (cursor.nodeType === 'comment') {
                comments += this.get_comment(cursor.nodeText);
            }
            else {
                comments = '';
            }
        }
        while (cursor.gotoNextSibling() !== false);
        return process_array;
    }

    get_deep_process(p: any) {
        const statement = this.get_item_from_childs(p, 'statement');
        const statement_item = this.get_item_from_childs(statement, 'statement_item');
        const procedural_timing_control_statement =
            this.get_item_from_childs(statement_item, 'procedural_timing_control_statement');
        if (procedural_timing_control_statement === undefined) {
            return this.get_item_from_childs(statement_item, 'seq_block') || statement_item;
        }
        const statement_or_null = this.get_item_from_childs(procedural_timing_control_statement, 'statement_or_null');
        const statement_2 = this.get_item_from_childs(statement_or_null, 'statement');
        const statement_item_2 = this.get_item_from_childs(statement_2, 'statement_item');
        // The begin/end of the process is optional
        return this.get_item_from_childs(statement_item_2, 'seq_block') || statement_item_2;
    }

    get_architecture_body(p: any) {
        let break_p = false;
        let arch_body = undefined;
        const cursor = p.walk();
        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'module_declaration') {
                arch_body = cursor.currentNode();
                break_p = true;
            }
        }
        while (cursor.gotoNextSibling() === true && break_p === false);
        return arch_body;
    }

    get_process_info(proc: any) {
        const stms = [];

        const p = proc.code;
        const name = this.get_process_label(p);
        const case_statements = this.get_case_process(p);
        for (let i = 0; i < case_statements.length; ++i) {
            const description = proc.comments;
            const init: any = [];
            const p_info = {
                'description': description.replace(/fsm_extract/g, ''),
                'name': '',
                'state_variable_name': '',
                'states': init
            };
            p_info.name = name;
            if (case_statements !== undefined && case_statements.length !== 0) {
                p_info.state_variable_name = this.get_state_variable_name(case_statements[i]);
                p_info.states = this.get_states(case_statements[i], p_info.state_variable_name);
                const check = this.check_empty_states_transitions(p_info.states);
                if (check === true) {
                    const result = this.force_case_stm(case_statements[i]);
                    p_info.state_variable_name = result.variable_name;
                    p_info.states = result.states;
                }
                stms.push(p_info);
            }
        }
        return stms;
    }

    //////////////////////////////////////////////////////////////////////////////
    // Force
    //////////////////////////////////////////////////////////////////////////////
    force_case_stm(p: any) {
        const state_names = this.get_state_names_from_case(p);
        const state_name_candidate = this.search_state_variable_candidates(p, state_names);
        const states = this.get_states(p, state_name_candidate);
        return { 'variable_name': state_name_candidate, 'states': states };
    }

    get_state_names_from_case(p: any) {
        const state_names = [];
        const state_names_case = this.search_multiple_in_tree(p, 'case_item_expression');
        for (let i = 0; i < state_names_case.length; ++i) {
            state_names.push(state_names_case[i].text);
        }
        return state_names;
    }

    search_state_variable_candidates(p: any, state_names: any) {
        const candidates = [];
        const signals = this.search_multiple_in_tree(p, 'blocking_assignment');
        for (let i = 0; i < signals.length; ++i) {
            const rigth = this.get_rigth_simple_waveform_assignment(signals[i]);
            if (rigth !== undefined) {
                const left = this.get_left_simple_waveform_assignment(signals[i]);
                if (get_expression_options(rigth).some(option => state_names.includes(option.value))) {
                    candidates.push(left);
                }
            }
        }

        const variables = this.search_multiple_in_tree(p, 'nonblocking_assignment');
        for (let i = 0; i < variables.length; ++i) {
            const rigth = this.get_rigth_simple_variable_assignment(variables[i]);
            if (rigth !== undefined) {
                const left = this.get_rigth_simple_variable_assignment(variables[i]);
                if (state_names.includes(rigth) === true) {
                    candidates.push(left);
                }
            }
        }
        const unique = this.mode(candidates);
        return unique;
    }

    mode(array: any) {
        if (array.length == 0) { return null; }
        const mode_map = [];
        let max_el = array[0], max_count = 1;
        for (let i = 0; i < array.length; i++) {
            const el = array[i];
            if (mode_map[el] == null) { mode_map[el] = 1; }
            else { mode_map[el]++; }
            if (mode_map[el] > max_count) {
                max_el = el;
                max_count = mode_map[el];
            }
        }
        return max_el;
    }
    //////////////////////////////////////////////////////////////////////////////

    get_states(p: any, state_variable_name: any) {
        // The state doesn't change with: next = state;
        const current_state = [state_variable_name, this.get_state_variable_name(p)];
        const case_items = this.get_item_multiple_from_childs(p, 'case_item');
        const case_state = [];
        for (let i = 0; i < case_items.length; ++i) {
            // There can be several states in the same item: A, B: next = C;
            const expressions = this.get_item_multiple_from_childs(case_items[i], 'case_item_expression');
            for (const expression of expressions) {
                const transitions = this.get_transitions(case_items[i], state_variable_name, undefined);
                for (const transition of transitions) {
                    if (current_state.includes(transition.destination)) {
                        transition.destination = expression.text;
                    }
                }
                case_state.push({
                    'name': expression.text,
                    'transitions': transitions,
                    'start_position': [expression.startPosition.row, expression.startPosition.column],
                    'end_position': [expression.endPosition.row, expression.endPosition.column]
                });
            }
        }
        return case_state;
    }

    get_transitions(p: any, state_variable_name: any, metacondition: any) {
        let assign_transitions: any = [];
        let if_transitions: any = [];
        let last_transitions: any = [];
        let transitions = [];
        let skip = false;
        let last = 0;

        let statement_or_null;
        if (p.type !== 'statement_or_null') {
            statement_or_null = this.get_item_from_childs(p, 'statement_or_null');
        }
        else {
            statement_or_null = p.walk().currentNode();
        }
        const statement = this.get_item_from_childs(statement_or_null, 'statement');
        const statement_item = this.get_item_from_childs(statement, 'statement_item');
        const seq_block = this.get_item_from_childs(statement_item, 'seq_block');
        let itera_item = [];
        if (seq_block === undefined) {
            itera_item = [statement_item];
            skip = true;
        }
        else {
            itera_item = this.get_item_multiple_from_childs(seq_block, 'statement_or_null');
        }
        for (let i = 0; i < itera_item.length; ++i) {
            let statement_item_2 = itera_item[i];
            if (skip === false) {
                const statement_2 = this.get_item_from_childs(itera_item[i], 'statement');
                statement_item_2 = this.get_item_from_childs(statement_2, 'statement_item');
            }
            //Search if
            let type;
            let block;
            const if_statement = this.get_item_from_childs(statement_item_2, 'conditional_statement');
            if (if_statement === undefined) {
                //Search assignment
                const assign_statement = this.get_item_from_childs(statement_item_2, 'blocking_assignment');
                if (assign_statement !== undefined) {
                    type = 'simple_waveform_assignment';
                    block = assign_statement;
                }
                else {
                    const nonassign_statement = this.get_item_from_childs(statement_item_2, 'nonblocking_assignment');
                    if (nonassign_statement !== undefined) {
                        type = 'simple_waveform_assignment';
                        block = nonassign_statement;
                    }
                }
            }
            else {
                type = 'if_statement';
                block = if_statement;
            }

            if (type === 'if_statement') {
                const tmp_transitions = this.get_if_transitions(block, state_variable_name, metacondition);
                if_transitions = if_transitions.concat(tmp_transitions);
                last = 0;
            }
            else if (type === 'simple_waveform_assignment') {
                const tmp_transitions = this.get_assignament_transitions(block, state_variable_name, metacondition);
                if (tmp_transitions.length !== 0 && tmp_transitions !== undefined) {
                    assign_transitions = tmp_transitions;
                    last_transitions = tmp_transitions;
                    last = 1;
                }
            }
        }

        if (last === 1) {
            transitions = last_transitions;
        }
        else {
            transitions = if_transitions.concat(assign_transitions);
        }
        return transitions;
    }

    get_if_transitions(p: any, state_variable_name: any, metacondition: any) {
        let transitions: any = [];
        const ifs = this.get_if_elsif_else(p);
        //Set else condition
        const conditions = [];
        let else_condition = '';
        for (let i = 0; i < ifs.length; ++i) {
            let condition = ifs[i].condition;
            if (condition !== '' && conditions.includes(condition) === false) {
                else_condition += `not (${condition})\n`;
            }
            else {
                const tmp_condition = else_condition.slice(0, -1);
                //Remove duplicate conditions
                const current_conditions = tmp_condition.split('\n');
                const unique = current_conditions.filter(this.only_unique);
                let condition_tmp = '';
                for (let i = 0; i < unique.length - 1; ++i) {
                    condition_tmp += unique[i] + '\n';
                }
                condition_tmp += unique[unique.length - 1] + '\n';
                condition = condition_tmp;
                ifs[i].condition = condition;
            }
            conditions.push(condition);
        }

        for (let i = 0; i < ifs.length; ++i) {
            const transition = this.get_transition(ifs[i], state_variable_name, metacondition);
            if (transition !== undefined) {
                transitions = transitions.concat(transition);
            }
        }
        return transitions;
    }

    get_if_elsif_else(p: any) {
        let ifs: any = [];
        const cursor = p.walk();
        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'else') {
                const break_p = false;
                while (break_p === false && cursor.gotoNextSibling() !== false) {
                    if (cursor.nodeType === 'statement_or_null') {
                        let item = this.get_item_from_childs(cursor.currentNode(), 'statement');
                        let statement_item = this.get_item_from_childs(item, 'statement_item');

                        const block_item = this.get_item_from_childs(statement_item, 'seq_block');
                        if (block_item !== undefined) {
                            item = this.get_item_from_childs(block_item, 'statement_or_null');
                            item = this.get_item_from_childs(item, 'statement');
                            statement_item = this.get_item_from_childs(item, 'statement_item');
                        }
                        item = this.get_item_from_childs(statement_item, 'conditional_statement');
                        if (item !== undefined) {
                            const tmp_ifs = this.get_if_elsif_else(item);
                            ifs = ifs.concat(tmp_ifs);
                        }
                        else {
                            const if_item_else = {
                                'condition': '',
                                'code': '',
                                'start_position': '',
                                'end_position': ''
                            };

                            const blocking_assignment = this.get_item_from_childs(
                                statement_item, 'blocking_assignment');
                            if (blocking_assignment !== undefined) {
                                if (block_item !== undefined) {
                                    if_item_else.code = block_item;
                                    // if_item_else.start_position = start_position;
                                    // if_item_else.end_position = end_position;
                                }
                                else {
                                    if_item_else.code = statement_item;
                                    // if_item_else.start_position = start_position;
                                    // if_item_else.end_position = end_position;
                                }
                                ifs.push(if_item_else);
                            }
                            else {
                                const nonblocking_assignment = this.get_item_from_childs(
                                    statement_item, 'nonblocking_assignment');
                                if (nonblocking_assignment !== undefined) {
                                    if (block_item !== undefined) {
                                        if_item_else.code = block_item;
                                        // if_item_else.start_position = start_position;
                                        // if_item_else.end_position = end_position;
                                    }
                                    else {
                                        if_item_else.code = statement_item;
                                        // if_item_else.start_position = start_position;
                                        // if_item_else.end_position = end_position;
                                    }
                                    ifs.push(if_item_else);
                                }
                            }
                        }
                    }
                }
            }
            else if (cursor.nodeType === 'if') {
                let break_p = false;
                const if_item = {
                    'condition': '',
                    'code': '',
                    'start_position': 0,
                    'end_position': 0
                };
                while (break_p === false && cursor.gotoNextSibling() !== false) {
                    if (cursor.nodeType === 'cond_predicate') {
                        let item = this.get_item_from_childs(cursor.currentNode(), 'expression');
                        if (item === undefined) {
                            item = this.get_item_from_childs(cursor.currentNode(), 'cond_pattern');
                        }

                        if (item !== undefined) {
                            if_item.condition = item.text;
                            if_item.start_position = item.startPosition;
                            if_item.end_position = item.endPosition;
                        }
                    }
                    else if (cursor.nodeType === 'statement_or_null') {
                        let item = this.get_item_from_childs(cursor.currentNode(), 'statement');
                        item = this.get_item_from_childs(item, 'statement_item');
                        if (this.get_item_from_childs(item, 'seq_block') !== undefined) {
                            item = this.get_item_from_childs(item, 'seq_block');
                            if_item.start_position = item.startPosition;
                            if_item.end_position = item.endPosition;
                            // item = this.get_item_from_childs(item, 'statement_or_null');
                            // item = this.get_item_from_childs(item, 'statement');
                            // item = this.get_item_from_childs(item, 'statement_item');
                        }
                        if_item.code = item;
                        break_p = true;
                        ifs.push(if_item);
                    }
                }
            }
        }
        while (cursor.gotoNextSibling() !== false);
        return ifs;
    }

    get_assignament_transitions(p: any, state_variable_name: any, metacondition: any) {
        const transitions = [];

        const tmp_destination = this.check_get_simple_waveform_assignment(p, state_variable_name);
        if (tmp_destination !== undefined) {
            const s_position = p.startPosition;
            const e_position = p.endPosition;
            const start_position = [s_position.row, e_position.column - 1];
            const end_position = [e_position.row, e_position.column];

            for (const option of get_expression_options(tmp_destination)) {
                transitions.push({
                    'condition': [option.condition, metacondition].filter(Boolean).join('\n'),
                    'destination': option.value,
                    'start_position': start_position,
                    'end_position': end_position
                });
            }
        }
        return transitions;
    }

    get_transition(p: any, state_variable_name: any, metacondition: any) {
        const condition = p.condition;
        const tmp_start_position = p.start_position;
        const tmp_end_position = p.end_position;

        const start_position = [tmp_start_position.row, tmp_start_position.column];
        const end_position = [tmp_end_position.row, tmp_end_position.column];
        const transitions = this.get_transitions_in_if(p.code, state_variable_name,
            condition, start_position, end_position, metacondition);
        return transitions;
    }

    get_start_position_array(p: any) {
        const tmp_position = p.code.startPosition;
        return tmp_position;
    }

    get_end_position_array(p: any) {
        const tmp_position = p.code.endPosition;
        return tmp_position;
    }

    get_transitions_in_if(p: any, state_variable_name: any, condition: any, start_position: any,
        end_position: any, metacondition: any) {

        let last = 0;
        let last_transitions = [];
        //if transitions
        let if_transitions: any = [];
        //assign transitions
        let assign_transitions = [];
        let transitions = [];
        let destination = undefined;
        const cursor = p.walk();
        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'blocking_assignment' || cursor.nodeType === 'nonblocking_assignment') {
                const tmp_destination = this.check_get_simple_waveform_assignment(
                    cursor.currentNode(), state_variable_name);
                if (tmp_destination !== undefined) {
                    destination = tmp_destination;
                    if (condition !== undefined && destination !== undefined) {
                        if (metacondition !== undefined && metacondition !== '') {
                            condition += `\n${metacondition}`;
                            const current_conditions = condition.split('\n');
                            const unique = current_conditions.filter(this.only_unique);
                            let condition_tmp = '';
                            for (let i = 0; i < unique.length - 1; ++i) {
                                condition_tmp += unique[i] + '\n';
                            }
                            condition_tmp += unique[unique.length - 1] + '\n';
                            condition = condition_tmp;
                        }

                        const if_condition = condition;
                        last = 1;
                        last_transitions = get_expression_options(destination).map(option => ({
                            'condition': [option.condition, if_condition].filter(Boolean).join('\n'),
                            'destination': option.value,
                            'start_position': start_position,
                            'end_position': end_position
                        }));
                        assign_transitions = last_transitions;
                    }
                }
            }
            else if (cursor.nodeType === 'simple_variable_assignment') {
                const tmp_destination = this.check_get_simple_variable_assignment(
                    cursor.currentNode(), state_variable_name);
                if (tmp_destination !== undefined) {
                    destination = tmp_destination;
                    if (condition !== undefined && destination !== undefined) {
                        const transition = {
                            'condition': '',
                            'destination': '',
                            'start_position': start_position,
                            'end_position': end_position
                        };
                        if (metacondition !== undefined && metacondition !== '') {
                            condition += `\n${metacondition}`;
                            const current_conditions = condition.split('\n');
                            const unique = current_conditions.filter(this.only_unique);
                            let condition_tmp = '';
                            for (let i = 0; i < unique.length - 1; ++i) {
                                condition_tmp += unique[i] + '\n';
                            }
                            condition_tmp += unique[unique.length - 1] + '\n';
                            condition = condition_tmp;
                        }

                        transition.condition = condition;
                        transition.destination = destination;
                        last = 1;
                        assign_transitions = [transition];
                        last_transitions = [transition];
                    }
                }
            }
            else if (cursor.nodeType === 'conditional_statement') {
                last = 0;
                const if_transitions_tmp = this.get_if_transitions(
                    cursor.currentNode(), state_variable_name, condition);
                if_transitions = if_transitions.concat(if_transitions_tmp);
            }
            else if (cursor.nodeType === 'statement_or_null') {
                last = 0;

                //check assignement
                let item = this.get_item_from_childs(cursor.currentNode(), 'statement');
                item = this.get_item_from_childs(item, 'statement_item');
                const item_0 = this.get_item_from_childs(item, 'blocking_assignment');
                const item_1 = this.get_item_from_childs(item, 'nonblocking_assignment');
                let if_item = true;
                if (item_0 !== undefined || item_1 !== undefined) {
                    if_item = false;
                }
                if (metacondition !== undefined && metacondition !== '') {
                    condition += `\n${metacondition}`;
                    const current_conditions = condition.split('\n');
                    const unique = current_conditions.filter(this.only_unique);
                    let condition_tmp = '';
                    for (let i = 0; i < unique.length - 1; ++i) {
                        condition_tmp += unique[i] + '\n';
                    }
                    condition_tmp += unique[unique.length - 1] + '\n';
                    condition = condition_tmp;
                }

                let if_transitions_tmp = [];
                //check block if
                const item_block_if = this.get_item_from_childs(item, 'conditional_statement');
                if (item_block_if === undefined) {
                    if_transitions_tmp = this.get_transitions(cursor.currentNode(), state_variable_name, condition);
                }
                else {
                    if_transitions_tmp = this.get_if_transitions(item_block_if, state_variable_name, condition);
                }

                if (if_item === false) {
                    if (if_transitions_tmp.length !== 0) {
                        assign_transitions = if_transitions_tmp;
                        last_transitions = if_transitions_tmp;
                    }
                }
                else {
                    if_transitions = if_transitions.concat(if_transitions_tmp);
                }

            }
        }
        while (cursor.gotoNextSibling() !== false);


        if (last !== 0) {
            transitions = last_transitions;
        }
        else {
            transitions = if_transitions.concat(assign_transitions);
        }
        return transitions;
    }

    check_get_simple_waveform_assignment(p: any, state_variable_name: any) {
        let destination = undefined;
        const left = this.get_left_simple_waveform_assignment(p);
        if (left === state_variable_name) {
            destination = this.get_rigth_simple_waveform_assignment(p);
        }
        return destination;
    }

    check_get_simple_variable_assignment(p: any, state_variable_name: any) {
        let destination = undefined;
        const left = this.get_left_simple_waveform_assignment(p);
        if (left === state_variable_name) {
            destination = this.get_rigth_simple_variable_assignment(p);
        }
        return destination;
    }

    get_left_simple_waveform_assignment(p: any) {
        let left = '';
        let item = this.get_item_from_childs(p, 'operator_assignment');
        item = this.get_item_from_childs(item, 'variable_lvalue');
        if (item !== undefined) {
            left = item.text;
        }
        if (left === '') {
            item = this.get_item_from_childs(p, 'variable_lvalue');
            if (item !== undefined) {
                left = item.text;
            }
        }
        return left;
    }

    get_rigth_simple_waveform_assignment(p: any) {
        let rigth = undefined;
        let item = this.get_item_from_childs(p, 'operator_assignment');
        item = this.get_item_from_childs(item, 'expression');
        if (item !== undefined) {
            rigth = item.text;
        }
        if (rigth === undefined) {
            item = this.get_item_from_childs(p, 'expression');
            if (item !== undefined) {
                rigth = item.text;
            }
        }
        return rigth;
    }

    get_rigth_simple_variable_assignment(p: any) {
        let rigth = undefined;
        const cursor = p.walk();
        cursor.gotoFirstChild();
        do {
            if (cursor.nodeType === 'simple_name') {
                rigth = cursor.nodeText;
            }
        }
        while (cursor.gotoNextSibling() !== false);
        return rigth;
    }

    get_state_variable_name(p: any) {
        let state_variable_name = undefined;
        const case_expression = this.get_item_from_childs(p, 'case_expression');
        if (case_expression !== undefined) {
            state_variable_name = case_expression.text;
        }
        return state_variable_name;
    }

    get_case_process(p: any) {
        const case_statement = this.search_multiple_in_tree(p, 'case_statement');
        return case_statement;
    }

    get_process_label(p: any) {
        let label_txt = '';
        const label = this.get_item_from_childs(p, "block_identifier");
        if (label === undefined) {
            label_txt = '';
        }
        else {
            label_txt = label.text;
        }
        return label_txt;
    }
}

