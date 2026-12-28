package familyquiz;

/** The AI could not do its part. The message is shown to the player. */
public class AiUnavailableException extends RuntimeException {
    AiUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
