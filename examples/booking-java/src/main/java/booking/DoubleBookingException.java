package booking;

/** Raised when a new slot overlaps one that is already reserved. */
public final class DoubleBookingException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public DoubleBookingException(String message) {
        super(message);
    }
}
