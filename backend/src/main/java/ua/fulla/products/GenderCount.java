package ua.fulla.products;

/** How many Published cards of one brand are women's, men's and unisex (the log after an import). */
public record GenderCount(String brandName, int women, int men, int unisex) {

    @Override
    public String toString() {
        return brandName + ": WOMEN " + women + ", MEN " + men + ", UNISEX " + unisex;
    }
}
