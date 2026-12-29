import { describe, expect, it } from 'vitest';
import { parseCsv, readStudents, toCsv } from './csv';

describe('csv', () => {
  it('reads quotes, line breaks and other separators', () => {
    expect(parseCsv('\ufeffa,"b, ""c""\nd"\r\n1,2\n\n')).toEqual([['a', 'b, "c"\nd'], ['1', '2']]);
    expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('finds the columns by their headings', () => {
    const r = readStudents('Sr No,Student Name,Roll No,Mobile Number,Email ID,Father Name,Father Mobile\n1,Asha Rao,DNS-01,98765 43210,asha@example.com,R Rao,9876500000');
    expect(r.rows).toEqual([{ name: 'Asha Rao', rollNo: 'DNS-01', phone: '98765 43210', email: 'asha@example.com', guardianName: 'R Rao', guardianContact: '9876500000' }]);
  });
  it('works out the columns when there are no headings', () => {
    const r = readStudents('Asha Rao, 9876543210\nVikram S., 9876543211');
    expect(r.hadHeadings).toBe(false);
    expect(r.rows).toEqual([{ name: 'Asha Rao', phone: '9876543210' }, { name: 'Vikram S.', phone: '9876543211' }]);
    expect(readStudents('asha@example.com\nv@example.com').rows[0]).toEqual({ email: 'asha@example.com' });
    expect(readStudents('Name,Phone\nA B,9.87654321E+09').rows[0]!.phone).toBe('9876543210');
  });
  it('writes cells a spreadsheet cannot run', () => {
    expect(toCsv(['a', 'b'], [['=HYPERLINK("x")', '+919876543210'], ['-1+2', 'x,"y"'], [null, -3]])).toBe(
      `a,b\r\n"'=HYPERLINK(""x"")",+919876543210\r\n'-1+2,"x,""y"""\r\n,-3\r\n`,
    );
  });
});
