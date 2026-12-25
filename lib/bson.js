import parser, { toJSString } from 'mongodb-query-parser';
import { BSON, Long, ObjectId } from 'mongodb';

const { EJSON } = BSON;

// A whole JS number in this range is written as a 32-bit integer when a document is saved.
const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;
// The driver turns 64-bit integers within ±2^53 into plain numbers and keeps larger ones as Long.
const MAX_PROMOTED_LONG = Long.fromNumber(2 ** 53);
const MIN_PROMOTED_LONG = Long.fromNumber(-(2 ** 53));

export const toBSON = parser;

// This function as the name suggests attempts to parse
// the free form string in to BSON, since the possibilities of failure
// are higher, this function uses a try..catch
export const toSafeBSON = function (string) {
  try {
    return toBSON(string);
  } catch (error) {
    console.error(error);
    return null;
  }
};

export const parseObjectId = function (string) {
  if (/^[\da-f]{24}$/i.test(string)) {
    return new ObjectId(string);
  }
  return toBSON(string);
};

// Convert BSON documents to string
export const toString = function (doc) {
  return toJSString(doc, '    ');
};

export const toJsonString = function (doc) {
  return EJSON.stringify(EJSON.serialize(doc));
};

// Takes a document read with `promoteValues: false` and turns its BSON number and symbol
// wrappers back into what the driver returns by default, except whole-number doubles in
// 32-bit range: as plain numbers those would be saved back as Int32, so they keep their
// Double wrapper and show in the editor as Double('25').
export const promoteKeepingDoubles = function (value) {
  if (Array.isArray(value)) {
    return value.map(promoteKeepingDoubles);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  switch (value._bsontype) {
    case 'Double': {
      const number = value.valueOf();
      const savedAsInt32 = Number.isSafeInteger(number) && number >= INT32_MIN && number <= INT32_MAX
        && !Object.is(number, -0);
      return savedAsInt32 ? value : number;
    }
    case 'Int32':
    case 'BSONSymbol': {
      return value.valueOf();
    }
    case 'Long': {
      const promoted = value.greaterThanOrEqual(MIN_PROMOTED_LONG) && value.lessThanOrEqual(MAX_PROMOTED_LONG);
      return promoted ? value.toNumber() : value;
    }
    default: {
      // Other BSON types, dates and regular expressions are kept as they are.
      if (Object.getPrototypeOf(value) !== Object.prototype) {
        return value;
      }
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, promoteKeepingDoubles(child)]));
    }
  }
};
