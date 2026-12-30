/** The rows of a read. A failed read throws, so it is never taken for "nothing there". */
export function read<T>(res: { data: unknown; error: { message: string } | null }): T | null {
  if (res.error) throw new Error(res.error.message);
  return res.data as T | null;
}
