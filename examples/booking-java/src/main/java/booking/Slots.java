package booking;

import java.util.ArrayList;
import java.util.List;

/** A tiny booking core: the system under test for the Java example. */
public final class Slots {
    private Slots() {}

    /** Two half-open slots overlap when each starts before the other ends. */
    public static boolean overlaps(Slot a, Slot b) {
        return a.start() < b.end() && b.start() < a.end();
    }

    /** Returns the schedule with {@code candidate} added, or refuses. */
    public static List<Slot> reserve(List<Slot> existing, Slot candidate) {
        if (candidate.end() <= candidate.start()) {
            throw new IllegalArgumentException("a slot must end after it starts");
        }
        for (Slot s : existing) {
            if (overlaps(s, candidate)) {
                throw new DoubleBookingException(candidate + " overlaps an existing booking");
            }
        }
        List<Slot> out = new ArrayList<>(existing);
        out.add(candidate);
        return List.copyOf(out);
    }
}
