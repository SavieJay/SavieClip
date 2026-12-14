class UserFacingError(Exception):
    """A problem with the user's input. Shown to them as-is and never retried."""
