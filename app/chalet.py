"""How deep the snow lies on the painted chalet, from Vail's own numbers.

The painting already carries a light coat. alpine/snow/ holds seven deeper coats
for each sky, painted from the picture's own snow; this picks which one to lay on.
"""

PAINTED = 11  # inches of snow already on the roof in the painting
# Extra inches shown by each deeper picture. The nearest one is used.
COATS = (6, 12, 19, 26, 34, 42, 50)


def roof_inches(base: float, last_day: float, last_week: float) -> float:
    """Old snow packs down to a little under half the mountain's base depth. A storm
    piles up light and deep, then settles over the following week."""
    earlier = max(last_week - last_day, 0)
    return 0.45 * base + 1.3 * last_day + 0.5 * earlier


def snow_level(base, last_day, last_week) -> int:
    """0 = the painting as it is, 7 = buried. Missing reports count as no snow."""
    extra = roof_inches(*(max(float(value or 0), 0) for value in (base, last_day, last_week))) - PAINTED
    steps = (0, *COATS)
    return sum(extra >= (low + high) / 2 for low, high in zip(steps, COATS))
