import * as path from "path";

export function getVerilogWasmPath() : string{
    return path.join(__dirname, "parsers", "tree-sitter-verilog.wasm");
}

export function getVhdlWasm() : string{
    return path.join(__dirname, "parsers", "tree-sitter-vhdl.wasm");
}

/**
 * Remove the characters of the comment: "//", "--" or the start and the end of a block comment.
 * The lines of a block comment can start with "*".
 */
export function get_comment_text(comment: string): string {
    const text = comment.slice(2);
    if (!comment.startsWith('/*')) {
        return text;
    }
    const [first, ...lines] = text.replace(/\*+\/\s*$/, '').trimEnd().split('\n');
    const with_text = lines.filter(line => line.trim() !== '');
    if (with_text.length === 0) {
        return first;
    }
    if (with_text.every(line => line.trim().startsWith('*'))) {
        return [first, ...lines.map(line => line.replace(/^\s*\* ?/, ''))].join('\n');
    }
    const indent = Math.min(...with_text.map(line => line.search(/\S/)));
    return [first, ...lines.map(line => line.substring(indent))].join('\n');
}
