import { FaqModel } from '../modules/Settings/Settings.model';
import CategoryModel from '../modules/Category/Category.model';
import { StorePlanModel } from '../modules/SubscriptionPayment/SubscriptionPayment.model';
import { STORE_PLAN_TYPE } from '../modules/SubscriptionPayment/SubscriptionPayment.constant';

/**
 * Seed the reference content the app reads but no flow creates: FAQs and the store plans
 * retailers buy. Both were empty, so the Help screen and the Plans screen rendered nothing.
 *
 * Each seed is skipped entirely once its collection has any document, so an admin's edits
 * are never overwritten and a restart never duplicates rows.
 *
 * Privacy policy and terms are deliberately NOT seeded: placeholder legal text shown to real
 * users is worse than an empty screen. An admin now writes them through
 * PATCH /settings/update-privacy-policy and /settings/update-terms-and-conditions.
 */

const DEFAULT_FAQS = [
  {
    question: 'How do I reserve a pair before coming to the store?',
    answer:
      'Open the product, tap Hold, and pay the deposit. The pair is taken off the shelf for the hold window shown on screen. Bring your pickup code to the store to collect it and pay the balance.',
  },
  {
    question: 'What happens if I miss my pickup window?',
    answer:
      'The hold is released, the pair goes back on sale, and the deposit is forfeited. You will get a notification as soon as the window closes.',
  },
  {
    question: 'How do I pay?',
    answer:
      'Checkout is handled by Stripe. For holds you pay the deposit in the app and the rest at the counter, in cash or by card.',
  },
  {
    question: 'Can I cancel an order?',
    answer:
      'Yes, while the store has not accepted it yet. Open the order and tap Cancel. If you have already paid, the refund goes back to your original payment method.',
  },
  {
    question: 'How do I sell my sneakers to a store?',
    answer:
      'Add the pair to your Locker, mark it available for trade-in, and make the locker public. Nearby stores can then send you purchase offers that you can accept, counter or decline.',
  },
  {
    question: 'What is the GoSNKR fee when I sell to a store?',
    answer:
      'GoSNKR takes 5% of the agreed price. The offer screen always shows the store offer, the 5% fee and the exact amount you receive before you accept.',
  },
  {
    question: 'How do I get alerts for my size?',
    answer:
      'Save your sizes in your profile and follow the stores and brands you care about. You can tune what each store notifies you about in Alert Preferences.',
  },
];

/**
 * Placeholder pricing so the Plans screen and the Stripe purchase flow are testable.
 * These are NOT commercial figures — an admin should set the real titles and prices before
 * launch. They are only inserted when no plan exists at all.
 */
const DEFAULT_STORE_PLANS = [
  {
    planType: STORE_PLAN_TYPE.SUBSCRIPTION,
    title: 'Starter',
    description: 'Placeholder plan — set real pricing before launch.',
    price: 29,
    durationDays: 30,
    features: ['Store profile and inventory', 'Order management', 'Basic analytics'],
    isActive: true,
  },
  {
    planType: STORE_PLAN_TYPE.SUBSCRIPTION,
    title: 'Pro',
    description: 'Placeholder plan — set real pricing before launch.',
    price: 79,
    durationDays: 30,
    features: ['Everything in Starter', 'Promotions and drops', 'Full store analytics'],
    isActive: true,
  },
  {
    planType: STORE_PLAN_TYPE.BOOST,
    title: '7-Day Visibility Boost',
    description: 'Placeholder plan — set real pricing before launch.',
    price: 19,
    durationDays: 7,
    features: ['Ranked first in nearby store discovery for 7 days'],
    isActive: true,
  },
];

/**
 * The categories the app's chips have always assumed. `legacyType` points each one at the
 * `Product.type` it replaces, so every product saved before categories existed is already
 * filed correctly and nothing needs migrating. An admin can rename, reorder, hide or add to
 * these from the dashboard.
 */
const DEFAULT_CATEGORIES = [
  { name: 'Sneakers', slug: 'sneakers', legacyType: 'Shoes', sortOrder: 1 },
  { name: 'Clothing', slug: 'clothing', legacyType: 'Clothing', sortOrder: 2 },
  { name: 'Accessories', slug: 'accessories', legacyType: 'Accessories', sortOrder: 3 },
];

const seedContent = async () => {
  try {
    const categoryCount = await CategoryModel.estimatedDocumentCount();

    if (categoryCount === 0) {
      await CategoryModel.insertMany(
        DEFAULT_CATEGORIES.map((c) => ({ ...c, isActive: true, description: '', image: '' }))
      );
      console.log(`✅ Seeded ${DEFAULT_CATEGORIES.length} product categories.`);
    } else {
      console.log('ℹ️ Categories already present. Skipping seed.');
    }

    const faqCount = await FaqModel.estimatedDocumentCount();

    if (faqCount === 0) {
      await FaqModel.insertMany(DEFAULT_FAQS);
      console.log(`✅ Seeded ${DEFAULT_FAQS.length} FAQs.`);
    } else {
      console.log('ℹ️ FAQs already present. Skipping seed.');
    }

    const planCount = await StorePlanModel.estimatedDocumentCount();

    if (planCount === 0) {
      await StorePlanModel.insertMany(DEFAULT_STORE_PLANS);
      console.log(
        `✅ Seeded ${DEFAULT_STORE_PLANS.length} store plans (placeholder pricing — set real prices before launch).`
      );
    } else {
      console.log('ℹ️ Store plans already present. Skipping seed.');
    }
  } catch (error) {
    // Seeding reference content must never stop the server from booting
    console.error('❌ Error seeding content:', error);
  }
};

export default seedContent;
