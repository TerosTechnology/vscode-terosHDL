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

import { keep_indentation } from '../../src/colibri/formatter/selection';

describe('Indentation of the formatted selection', () => {
    it('keeps the column of the first line', () => {
        expect(keep_indentation('    if a then\nb<=c;\n    end if;', 'if a then\n  b <= c;\nend if;\n'))
            .toBe('    if a then\n      b <= c;\n    end if;');
    });

    it('works with tabs and with the Windows end of line', () => {
        expect(keep_indentation('\ta<=b;\r\n\tc<=d;', 'a <= b;\r\nc <= d;')).toBe('\ta <= b;\n\tc <= d;');
    });

    it('removes the indentation of the formatter', () => {
        expect(keep_indentation('  a;\n  b;', '      a;\n        b;\n   c;')).toBe('  a;\n    b;\n  c;');
    });

    it('does not write spaces in the empty lines', () => {
        expect(keep_indentation('  a;\n\n  b;', '\na;\n\nb;\n\n')).toBe('  a;\n\n  b;');
    });

    it('does not remove the code if the formatter returns nothing', () => {
        expect(keep_indentation('  a;', '\n')).toBe('  a;');
    });
});
