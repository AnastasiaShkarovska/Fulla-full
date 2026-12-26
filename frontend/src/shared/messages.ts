/**
 * The texts of the page, in the language of this page load (UA / EN, shared/language.ts).
 * Every page imports its texts from here, never from messages.uk.ts / messages.en.ts directly.
 * The language is read once when the app loads; the header's UA / EN switch saves the choice and
 * reloads the page (switchLanguage), so a page never mixes two languages.
 * messages.uk.ts stays the source of the Ukrainian texts; messages.en.ts mirrors its exports.
 */
import { APP_LANGUAGE } from "./locale";
import * as en from "./messages.en";
import * as uk from "./messages.uk";
import type { Widen } from "./textTypes";

const EN = APP_LANGUAGE === "EN";

export type { InfoSlug } from "./messages.uk";
/** Keys (not texts): the same in both languages. */
export { INFO_MENU_SLUGS, INFO_SLUGS } from "./messages.uk";

export const categoryLabels: Widen<typeof uk.categoryLabels> = EN
  ? en.categoryLabels
  : uk.categoryLabels;
export const colorLabels: Widen<typeof uk.colorLabels> = EN
  ? en.colorLabels
  : uk.colorLabels;
export const colorGroupLabels: Widen<typeof uk.colorGroupLabels> = EN
  ? en.colorGroupLabels
  : uk.colorGroupLabels;
export const brandNameInvalidMessage = EN
  ? en.brandNameInvalidMessage
  : uk.brandNameInvalidMessage;
export const websiteUrlInvalidMessage = EN
  ? en.websiteUrlInvalidMessage
  : uk.websiteUrlInvalidMessage;
export const messages: Widen<typeof uk.messages> = EN
  ? en.messages
  : uk.messages;
export const pluralUk: Widen<typeof uk.pluralUk> = EN
  ? en.pluralUk
  : uk.pluralUk;
export const productsCount: Widen<typeof uk.productsCount> = EN
  ? en.productsCount
  : uk.productsCount;
export const newProductsCount: Widen<typeof uk.newProductsCount> = EN
  ? en.newProductsCount
  : uk.newProductsCount;
export const brandsCount: Widen<typeof uk.brandsCount> = EN
  ? en.brandsCount
  : uk.brandsCount;
export const savedProductsTexts = EN
  ? en.savedProductsTexts
  : uk.savedProductsTexts;
export const sortTexts: Widen<typeof uk.sortTexts> = EN
  ? en.sortTexts
  : uk.sortTexts;
export const favoritesTexts: Widen<typeof uk.favoritesTexts> = EN
  ? en.favoritesTexts
  : uk.favoritesTexts;
export const forYouTexts: Widen<typeof uk.forYouTexts> = EN
  ? en.forYouTexts
  : uk.forYouTexts;
export const favoritesLimitTexts = EN
  ? en.favoritesLimitTexts
  : uk.favoritesLimitTexts;
export const searchTexts: Widen<typeof uk.searchTexts> = EN
  ? en.searchTexts
  : uk.searchTexts;
export const headerTexts: Widen<typeof uk.headerTexts> = EN
  ? en.headerTexts
  : uk.headerTexts;
export const genderTexts: Widen<typeof uk.genderTexts> = EN
  ? en.genderTexts
  : uk.genderTexts;
export const catalogMenuTexts: Widen<typeof uk.catalogMenuTexts> = EN
  ? en.catalogMenuTexts
  : uk.catalogMenuTexts;
export const productCardTexts: Widen<typeof uk.productCardTexts> = EN
  ? en.productCardTexts
  : uk.productCardTexts;
export const feedTexts: Widen<typeof uk.feedTexts> = EN
  ? en.feedTexts
  : uk.feedTexts;
export const paginationTexts: Widen<typeof uk.paginationTexts> = EN
  ? en.paginationTexts
  : uk.paginationTexts;
export const catalogTexts: Widen<typeof uk.catalogTexts> = EN
  ? en.catalogTexts
  : uk.catalogTexts;
export const isErrorCode: Widen<typeof uk.isErrorCode> = EN
  ? en.isErrorCode
  : uk.isErrorCode;
export const errorText: Widen<typeof uk.errorText> = EN
  ? en.errorText
  : uk.errorText;
export const loginTexts: Widen<typeof uk.loginTexts> = EN
  ? en.loginTexts
  : uk.loginTexts;
export const brandRegisterTexts = EN
  ? en.brandRegisterTexts
  : uk.brandRegisterTexts;
export const heroBannerTexts: Widen<typeof uk.heroBannerTexts> = EN
  ? en.heroBannerTexts
  : uk.heroBannerTexts;
export const storeCitiesTexts: Widen<typeof uk.storeCitiesTexts> = EN
  ? en.storeCitiesTexts
  : uk.storeCitiesTexts;
export const buyerProfileTexts = EN
  ? en.buyerProfileTexts
  : uk.buyerProfileTexts;
export const wardrobeTexts: Widen<typeof uk.wardrobeTexts> = EN
  ? en.wardrobeTexts
  : uk.wardrobeTexts;
export const buyerAuthTexts: Widen<typeof uk.buyerAuthTexts> = EN
  ? en.buyerAuthTexts
  : uk.buyerAuthTexts;
export const forgotPasswordTexts = EN
  ? en.forgotPasswordTexts
  : uk.forgotPasswordTexts;
export const cabinetHomeTexts: Widen<typeof uk.cabinetHomeTexts> = EN
  ? en.cabinetHomeTexts
  : uk.cabinetHomeTexts;
export const publishTexts: Widen<typeof uk.publishTexts> = EN
  ? en.publishTexts
  : uk.publishTexts;
export const hedgehogScreenTexts: Widen<typeof uk.hedgehogScreenTexts> = EN
  ? en.hedgehogScreenTexts
  : uk.hedgehogScreenTexts;
export const confirmTexts: Widen<typeof uk.confirmTexts> = EN
  ? en.confirmTexts
  : uk.confirmTexts;
export const siteImportTexts: Widen<typeof uk.siteImportTexts> = EN
  ? en.siteImportTexts
  : uk.siteImportTexts;
export const cabinetHeaderTexts = EN
  ? en.cabinetHeaderTexts
  : uk.cabinetHeaderTexts;
export const brandProductsTexts = EN
  ? en.brandProductsTexts
  : uk.brandProductsTexts;
export const editProductTexts: Widen<typeof uk.editProductTexts> = EN
  ? en.editProductTexts
  : uk.editProductTexts;
export const csvImportTexts: Widen<typeof uk.csvImportTexts> = EN
  ? en.csvImportTexts
  : uk.csvImportTexts;
export const csvInstructionTexts = EN
  ? en.csvInstructionTexts
  : uk.csvInstructionTexts;
export const cartTexts: Widen<typeof uk.cartTexts> = EN
  ? en.cartTexts
  : uk.cartTexts;
export const checkoutTexts: Widen<typeof uk.checkoutTexts> = EN
  ? en.checkoutTexts
  : uk.checkoutTexts;
export const deliveryProfileTexts = EN
  ? en.deliveryProfileTexts
  : uk.deliveryProfileTexts;
export const plusTexts: Widen<typeof uk.plusTexts> = EN
  ? en.plusTexts
  : uk.plusTexts;
export const paymentTexts: Widen<typeof uk.paymentTexts> = EN
  ? en.paymentTexts
  : uk.paymentTexts;
export const orderStatusTexts: Widen<typeof uk.orderStatusTexts> = EN
  ? en.orderStatusTexts
  : uk.orderStatusTexts;
export const brandReturnsTexts: Widen<typeof uk.brandReturnsTexts> = EN
  ? en.brandReturnsTexts
  : uk.brandReturnsTexts;
export const adminTexts: Widen<typeof uk.adminTexts> = EN
  ? en.adminTexts
  : uk.adminTexts;
export const returnsTexts: Widen<typeof uk.returnsTexts> = EN
  ? en.returnsTexts
  : uk.returnsTexts;
export const myOrdersTexts: Widen<typeof uk.myOrdersTexts> = EN
  ? en.myOrdersTexts
  : uk.myOrdersTexts;
export const brandOrdersTexts: Widen<typeof uk.brandOrdersTexts> = EN
  ? en.brandOrdersTexts
  : uk.brandOrdersTexts;
export const stockTexts: Widen<typeof uk.stockTexts> = EN
  ? en.stockTexts
  : uk.stockTexts;
export const termsTexts: Widen<typeof uk.termsTexts> = EN
  ? en.termsTexts
  : uk.termsTexts;
export const paymentSettingsTexts: Widen<typeof uk.paymentSettingsTexts> = EN
  ? en.paymentSettingsTexts
  : uk.paymentSettingsTexts;
export const brandStatsTexts: Widen<typeof uk.brandStatsTexts> = EN
  ? en.brandStatsTexts
  : uk.brandStatsTexts;
export const brandTermsTexts: Widen<typeof uk.brandTermsTexts> = EN
  ? en.brandTermsTexts
  : uk.brandTermsTexts;
export const styleTexts: Widen<typeof uk.styleTexts> = EN
  ? en.styleTexts
  : uk.styleTexts;
export const feedRankingTexts: Widen<typeof uk.feedRankingTexts> = EN
  ? en.feedRankingTexts
  : uk.feedRankingTexts;
export const sideMenuTexts: Widen<typeof uk.sideMenuTexts> = EN
  ? en.sideMenuTexts
  : uk.sideMenuTexts;
export const infoTexts: Widen<typeof uk.infoTexts> = EN
  ? en.infoTexts
  : uk.infoTexts;
export const discountTexts: Widen<typeof uk.discountTexts> = EN
  ? en.discountTexts
  : uk.discountTexts;
export const themeTexts: Widen<typeof uk.themeTexts> = EN
  ? en.themeTexts
  : uk.themeTexts;
export const commonTexts: Widen<typeof uk.commonTexts> = EN
  ? en.commonTexts
  : uk.commonTexts;
export const brandCabinetTexts = EN
  ? en.brandCabinetTexts
  : uk.brandCabinetTexts;
export const termsPageTexts: Widen<typeof uk.termsPageTexts> = EN
  ? en.termsPageTexts
  : uk.termsPageTexts;
export const reviewTexts: Widen<typeof uk.reviewTexts> = EN
  ? en.reviewTexts
  : uk.reviewTexts;
export const cabinetReviewTexts: Widen<typeof uk.cabinetReviewTexts> = EN
  ? en.cabinetReviewTexts
  : uk.cabinetReviewTexts;
export const voiceSearchTexts: Widen<typeof uk.voiceSearchTexts> = EN
  ? en.voiceSearchTexts
  : uk.voiceSearchTexts;
export const filtersBarTexts: Widen<typeof uk.filtersBarTexts> = EN
  ? en.filtersBarTexts
  : uk.filtersBarTexts;
export const questionTexts: Widen<typeof uk.questionTexts> = EN
  ? en.questionTexts
  : uk.questionTexts;
export const brandQuestionTexts: Widen<typeof uk.brandQuestionTexts> = EN
  ? en.brandQuestionTexts
  : uk.brandQuestionTexts;
export const adminQuestionTexts: Widen<typeof uk.adminQuestionTexts> = EN
  ? en.adminQuestionTexts
  : uk.adminQuestionTexts;
export const newArrivalsTexts: Widen<typeof uk.newArrivalsTexts> = EN
  ? en.newArrivalsTexts
  : uk.newArrivalsTexts;
export const eventsTexts: Widen<typeof uk.eventsTexts> = EN
  ? en.eventsTexts
  : uk.eventsTexts;
export const looksTexts: Widen<typeof uk.looksTexts> = EN
  ? en.looksTexts
  : uk.looksTexts;
export const rewardsTexts: Widen<typeof uk.rewardsTexts> = EN
  ? en.rewardsTexts
  : uk.rewardsTexts;
export const certificateTexts: Widen<typeof uk.certificateTexts> = EN
  ? en.certificateTexts
  : uk.certificateTexts;
export const swipeGuideTexts: Widen<typeof uk.swipeGuideTexts> = EN
  ? en.swipeGuideTexts
  : uk.swipeGuideTexts;
export const tailoringTexts: Widen<typeof uk.tailoringTexts> = EN
  ? en.tailoringTexts
  : uk.tailoringTexts;
export const sellTexts: Widen<typeof uk.sellTexts> = EN
  ? en.sellTexts
  : uk.sellTexts;
export const advertiseTexts: Widen<typeof uk.advertiseTexts> = EN
  ? en.advertiseTexts
  : uk.advertiseTexts;
