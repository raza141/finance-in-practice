import { describe, expect, it } from "vitest";

import { ProofStorage } from "./ProofStorage";

const file = (bytes: string, type: string) => new File([bytes], "x", { type });

describe("ProofStorage.verify", () => {
  it("takes a real PDF and PNG", async () => {
    expect(
      await ProofStorage.verify(file("%PDF-1.7 ...", "application/pdf")),
    ).toBeNull();
    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "x",
      { type: "image/png" },
    );
    expect(await ProofStorage.verify(png)).toBeNull();
  });

  it("refuses a script or page renamed as an image or PDF, and other types", async () => {
    expect(
      await ProofStorage.verify(file("<html><script>x</script>", "image/jpeg")),
    ).not.toBeNull();
    expect(
      await ProofStorage.verify(file("import os", "application/pdf")),
    ).not.toBeNull();
    expect(
      await ProofStorage.verify(file("print(1)", "text/x-python")),
    ).not.toBeNull();
  });
});
