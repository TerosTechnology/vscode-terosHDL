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

const get_indentation = (line: string): string => (line.match(/^[ \t]*/) as string[])[0];

/**
 * Move the formatted code to the column of the original one. The formatters only see the selected lines, so their result
 * starts in the first column.
 * @param original Selected lines, before the format
 * @param formatted Selected lines, after the format
 */
export function keep_indentation(original: string, formatted: string): string {
    const is_code = (line: string) => line.trim() !== '';
    const lines = formatted.split(/\r?\n/);
    const first = lines.findIndex(is_code);
    if (first === -1) {
        return original;
    }
    const last = lines.length - [...lines].reverse().findIndex(is_code);

    const base = get_indentation(original.split(/\r?\n/).find(is_code) ?? '');
    const current = get_indentation(lines[first]);
    return lines.slice(first, last).map(line => {
        if (!is_code(line)) {
            return '';
        }
        return base + (line.startsWith(current) ? line.slice(current.length) : line.trimStart());
    }).join('\n');
}
