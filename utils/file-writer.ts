// Runtime 的 BOOL 可能是原始值，也可能由桥接对象包装。
function succeeded(result: any): boolean {
  if (typeof result === "boolean") return result;
  const value = typeof result?.jsValue === "function" ? result.jsValue() : result;
  return value === true || value === 1;
}

/** 同步追加写入本地文件。使用完毕后须调用 close。 */
export class FileWriter {
  private handle: any;

  /**
   * 打开文件，缺失时创建。父目录必须存在，打开失败时抛出异常。
   * @param path - JSBox 文件路径。
   */
  constructor(path: string) {
    const absolutePath = $file.absolutePath(path);
    if (!absolutePath || $file.isDirectory(path)) throw new Error(`Invalid file path: ${path}`);
    if (!$file.exists(path)) {
      // NSDataWritingWithoutOverwriting 避免覆盖刚被其他写入者创建的文件。
      const empty = $data({ string: "" }).ocValue();
      if (!succeeded(empty.invoke("writeToFile:options:error", absolutePath, 2, null)) && !$file.exists(path)) {
        throw new Error(`Cannot create file: ${path}`);
      }
    }
    this.handle = $objc("NSFileHandle").invoke("fileHandleForWritingAtPath", absolutePath);
    if (!this.handle) throw new Error(`Cannot open file: ${path}`);
    $objc_retain(this.handle);
  }

  /**
   * 追加 UTF-8 文本或二进制数据，不自动换行。已关闭或写入失败时返回 false。
   * @param value - 文本或二进制数据。
   * @returns 操作是否成功。
   */
  write(value: string | NSData): boolean {
    if (!this.handle) return false;
    const data = typeof value === "string" ? $data({ string: value }) : value;
    return (
      this.handle.invoke("seekToEndReturningOffset:error", null, null) === true &&
      this.handle.invoke("writeData:error", data.ocValue(), null) === true
    );
  }

  /**
   * 关闭并释放句柄，重复调用不会再次释放。
   * @returns 操作是否成功。
   */
  close(): boolean {
    const handle = this.handle;
    if (!handle) return true;
    this.handle = null;
    try {
      return succeeded(handle.invoke("closeAndReturnError", null));
    } finally {
      $objc_release(handle);
    }
  }
}

/**
 * 追加二进制数据，文件不存在时创建。打开、写入或关闭失败时返回 false。
 * @param path - JSBox 文件路径。
 * @param data - 待追加的数据。
 * @returns 操作是否成功。
 */
export function appendData(path: string, data: NSData): boolean {
  try {
    const writer = new FileWriter(path);
    let written: boolean;
    let closed: boolean;
    try {
      written = writer.write(data);
    } finally {
      closed = writer.close();
    }
    return written && closed;
  } catch {
    return false;
  }
}

/**
 * 追加 UTF-8 文本，不自动换行，失败时返回 false。
 * @param path - JSBox 文件路径。
 * @param text - 待追加的文本。
 * @returns 操作是否成功。
 */
export function appendText(path: string, text: string): boolean {
  return appendData(path, $data({ string: text }));
}
