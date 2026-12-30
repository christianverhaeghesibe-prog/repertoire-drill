export function getBoardCoordinateLabels(square, orientation = "White") {
  if (!/^[a-h][1-8]$/.test(square || "")) {
    throw new Error("A board square must be a valid algebraic coordinate.");
  }
  const flipped = orientation === "Black";
  return {
    rank: square[0] === (flipped ? "h" : "a"),
    file: Number(square[1]) === (flipped ? 8 : 1),
  };
}
