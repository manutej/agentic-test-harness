package booking;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import net.jqwik.api.Arbitraries;
import net.jqwik.api.Arbitrary;
import net.jqwik.api.Example;
import net.jqwik.api.ForAll;
import net.jqwik.api.Property;
import net.jqwik.api.Provide;

/**
 * Checks for the booking story. Each method name cites the obligation it holds: Claim_suffix__what.
 * Method names, not @DisplayName, because build tools do not reliably write display names to the XML report.
 * Examples use jqwik's @Example so that one test engine reports the whole class; with plain JUnit 5 they would be @Test.
 */
class SlotsTest {

    @Example
    void C1_a__anOverlappingSlotIsRejected() {
        List<Slot> booked = Slots.reserve(List.of(), new Slot(540, 600)); // 9:00-10:00
        assertThrows(DoubleBookingException.class, () -> Slots.reserve(booked, new Slot(570, 630)));
    }

    @Property(seed = "20261207")
    boolean C1_b__overlapIsSymmetric(@ForAll("slots") Slot a, @ForAll("slots") Slot b) {
        return Slots.overlaps(a, b) == Slots.overlaps(b, a);
    }

    @Property(seed = "20261207")
    void C1_c__noSequenceOfReservationsEndsDoubleBooked(@ForAll("requests") List<Slot> requests) {
        List<Slot> schedule = List.of();
        for (Slot r : requests) {
            try {
                schedule = Slots.reserve(schedule, r);
            } catch (DoubleBookingException refused) {
                // a refusal is a correct outcome; the invariant is checked on what was accepted
            }
        }
        for (int i = 0; i < schedule.size(); i++) {
            for (int j = i + 1; j < schedule.size(); j++) {
                assertFalse(Slots.overlaps(schedule.get(i), schedule.get(j)));
            }
        }
    }

    @Example
    void C2_a__aSlotThatEndsBeforeOrWhenItStartsIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> Slots.reserve(List.of(), new Slot(600, 540)));
        assertThrows(IllegalArgumentException.class, () -> Slots.reserve(List.of(), new Slot(600, 600)));
    }

    @Example
    void K1__backToBackSlotsAreNotADoubleBooking() {
        List<Slot> booked = Slots.reserve(List.of(), new Slot(540, 600));
        assertEquals(List.of(new Slot(540, 600), new Slot(600, 660)), Slots.reserve(booked, new Slot(600, 660)));
    }

    @Provide
    Arbitrary<Slot> slots() {
        return Arbitraries.integers().between(0, 1439)
            .flatMap(start -> Arbitraries.integers().between(start + 1, 1440).map(end -> new Slot(start, end)));
    }

    @Provide
    Arbitrary<List<Slot>> requests() {
        return slots().list().ofMaxSize(12);
    }
}
