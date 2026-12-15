"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { FileWriter, appendText, appendData } = require("../dist/utils/file-writer");

function setup(failure) {
  const state = { bytes: null, retained: 0, closes: 0, writes: 0 };
  Object.assign(globalThis, {
    $file: {
      absolutePath: (path) => "/" + path,
      exists: () => state.bytes !== null,
      isDirectory: () => false,
    },
    $data: ({ string }) => ({
      ocValue: () => ({
        bytes: Buffer.from(string),
        invoke(selector, path, options) {
          assert.equal(selector, "writeToFile:options:error");
          assert.equal(options, 2);
          assert.equal(state.bytes, null);
          state.bytes = this.bytes;
          return true;
        },
      }),
    }),
    $objc_retain: () => state.retained++,
    $objc_release: () => state.retained--,
    $objc: (name) => ({
      invoke(selector, path) {
        assert.equal(name, "NSFileHandle");
        assert.equal(selector, "fileHandleForWritingAtPath");
        assert.equal(path, "/log");
        if (failure === "open") return null;
        let offset = 0;
        return {
          invoke(method, data) {
            switch (method) {
              case "seekToEndReturningOffset:error":
                offset = state.bytes.length;
                return failure !== "seek";
              case "writeData:error":
                state.writes++;
                if (failure === "throw") throw new Error("bridge");
                if (failure === "write") return false;
                assert.equal(offset, state.bytes.length);
                state.bytes = Buffer.concat([state.bytes, data.bytes]);
                return true;
              case "closeAndReturnError":
                state.closes++;
                return failure !== "close";
              default:
                throw new Error(method);
            }
          },
        };
      },
    }),
  });
  return state;
}

test("preserves existing bytes and appends UTF-8 and binary data", () => {
  const state = setup();
  assert.ok(appendText("log", "原文\n"));
  const writer = new FileWriter("log");
  assert.ok(writer.write("🙂"));
  assert.ok(appendData("log", { ocValue: () => ({ bytes: Buffer.from([0, 255]) }) }));
  assert.ok(writer.write("尾"));
  assert.ok(writer.close());
  assert.ok(writer.close());
  assert.equal(writer.write("closed"), false);
  assert.deepEqual(state.bytes, Buffer.concat([Buffer.from("原文\n🙂"), Buffer.from([0, 255]), Buffer.from("尾")]));
  assert.equal(state.retained, 0);
  assert.equal(state.closes, 3);
});

test("reports failures and releases every opened handle", () => {
  for (const failure of ["open", "seek", "write", "throw", "close"]) {
    const state = setup(failure);
    assert.equal(appendText("log", "x"), false);
    assert.equal(state.retained, 0);
    assert.equal(state.closes, failure === "open" ? 0 : 1);
    if (failure === "seek") assert.equal(state.writes, 0);
  }
});
