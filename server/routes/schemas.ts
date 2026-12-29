import { Type } from 'typebox';

export const Uuid = Type.String({ format: 'uuid' });
export const Text = (max: number, min = 0) => Type.String({ minLength: min, maxLength: max });
export const Maybe = <T extends Parameters<typeof Type.Optional>[0]>(t: T) => Type.Optional(t);
export const IdParams = Type.Object({ id: Uuid });
export const DateText = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
export const Password = Type.String({ minLength: 1, maxLength: 200 });
/** Staff routes: only an administrator's value is used. */
export const InstituteQuery = Type.Object({ institute: Type.Optional(Uuid) });
