package booking;

/** A half-open interval in minutes since midnight: [start, end). */
public record Slot(int start, int end) {}
