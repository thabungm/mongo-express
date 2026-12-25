import {
  BSON, BSONSymbol, Binary, Double, Int32, Long, ObjectId,
} from 'mongodb';
import { expect } from 'chai';
import htmlParser from 'node-html-parser';
import { createServer, getDocumentUrl } from '../../testHttpUtils.js';
import {
  cleanAndCloseDb, initializeDb, getFirstDocumentId, testDbName as dbName, testCollection, testURLCollectionName,
} from '../../testMongoUtils.js';

const { UUID } = BSON;

// const collectionName = mongoUtils.testCollectionName;
const urlColName = testURLCollectionName;

// The editor text exactly as the browser would see it (entities decoded).
const editorText = (html) => htmlParser.parse(html).querySelector('#document').text;

// Each run gets a collection of its own, so HubLaunch can run these cases side by side.
const caseToken = (process.env.HULA_E2E_CASE_TOKEN || new ObjectId().toHexString())
  .replaceAll(/[^\w-]/g, '-').slice(0, 60);

describe('Router document', () => {
  let request;
  let close;
  let db;
  before(() => initializeDb()
    .then((newDb) => {
      db = newDb;
      return createServer();
    }).then((server) => {
      request = server.request;
      close = server.close;
    }));

  it('GET /db/<dbName>/<collection>/<document> (_id: ObjectId) should return html', () => {
    const docId = getFirstDocumentId();
    return request.get(getDocumentUrl(dbName, urlColName, docId)).expect(200)
      .then((res) => {
        expect(res.text).to.match(new RegExp(`<title>${docId} - Mongo Express</title>`));
      });
  });
  it('GET /db/<dbName>/<collection>/<document> (_id: Long - positive) should return html', async () => {
    const long = '0';
    const _id = new Long(long);
    const doc = { _id };
    await testCollection(db).insertOne(doc);
    return request.get(`/db/${dbName}/${urlColName}/${long}`).query({ type: 'L' }).expect(200)
      .then((res) => {
        expect(res.text).to.match(new RegExp(`<title>${long} - Mongo Express</title>`));
      })
      .finally(() => testCollection(db).deleteOne({ _id }));
  });
  it('GET /db/<dbName>/<collection>/<document> (_id: Long - negative) should return html', async () => {
    const long = '-1';
    const _id = new Long(long);
    const doc = { _id };
    await testCollection(db).insertOne(doc);
    return request.get(`/db/${dbName}/${urlColName}/${long}`).query({ type: 'L' }).expect(200)
      .then((res) => {
        expect(res.text).to.match(new RegExp(`<title>${long} - Mongo Express</title>`));
      })
      .finally(() => testCollection(db).deleteOne({ _id }));
  });
  it('GET /db/<dbName>/<collection>/<document> (_id: UUID) should return html', async () => {
    const uuid = new UUID().toString();
    const hex = uuid.split('-').join('');
    const buffer = new Buffer.from(hex, 'hex');
    const _id = new Binary(buffer, Binary.SUBTYPE_UUID);
    const doc = { _id };
    await testCollection(db).insertOne(doc);
    return request.get(getDocumentUrl(dbName, urlColName, uuid)).query({ subtype: Binary.SUBTYPE_UUID }).expect(200)
      .then((res) => {
        expect(res.text).to.match(new RegExp(`<title>${uuid} - Mongo Express</title>`));
      })
      .finally(() => testCollection(db).deleteOne({ _id }));
  });

  describe('POST /db/<dbName>/<collection> should add a new document', () => {
    it('ObjectId()', async () => {
      const testValue = 'ObjectId()';
      await request.post(`/db/${dbName}/${urlColName}`).send({ document: `{_id:ObjectId(),testValue:"${testValue}"}` }).expect(302);
      const result = await testCollection(db).findOne({ testValue });
      expect(ObjectId.isValid(result._id.toString())).to.equal(true);
      await testCollection(db).deleteOne({ _id: result._id });
    });
    it('ObjectId(<object_id>)', async () => {
      const testValue = new ObjectId();
      await request.post(`/db/${dbName}/${urlColName}`).send({ document: `{_id:ObjectId("${testValue}"),testValue:"${testValue}"}` }).expect(302);
      const result = await testCollection(db).findOne({ testValue: testValue.toString() });
      expect(ObjectId.isValid(result._id.toString())).to.equal(true);
      await testCollection(db).deleteOne({ _id: result._id });
    });
    it('UUID()', async () => {
      const testValue = 'UUID()';
      await request.post(`/db/${dbName}/${urlColName}`).send({ document: `{_id:UUID(),testValue:"${testValue}"}` }).expect(302);
      const result = await testCollection(db).findOne({ testValue });
      expect(UUID.isValid(result._id.toString())).to.equal(true);
      await testCollection(db).deleteOne({ _id: result._id });
    });
    it('UUID(<uuid>)', async () => {
      const testUuid = new UUID();
      const testValue = `UUID("${testUuid}")`;
      await request.post(`/db/${dbName}/${urlColName}`).send({ document: `{_id:${testValue},testValue:${testValue}}` }).expect(302);
      const result = await testCollection(db).findOne({ testValue: new UUID(testUuid) });
      expect(UUID.isValid(result._id.toString())).to.equal(true);
      await testCollection(db).deleteOne({ _id: result._id });
    });
    it('Integer', async () => {
      const testId = 1;
      const testValue = '1';
      await request.post(`/db/${dbName}/${urlColName}`).send({ document: `{_id:${testValue},testValue:${testValue}}` }).expect(302);
      const result = await testCollection(db).findOne({ testValue: testId });
      expect(Number.isSafeInteger(result._id)).to.equal(true);
      await testCollection(db).deleteOne({ _id: result._id });
    });
  });
  describe('DEL /db/<dbName>/<collection>/<document>', () => {
    it('should delete the document', async () => {
      const _id = new ObjectId();
      await testCollection(db).insertOne({ _id, testValue: 'toDelete' });

      await request.delete(getDocumentUrl(dbName, urlColName, _id.toString())).expect(302);

      expect(await testCollection(db).findOne({ _id })).to.equal(null);
    });

    it('should preserve the collection view params in the redirect', async () => {
      const _id = new ObjectId();
      await testCollection(db).insertOne({ _id, testValue: 'toDelete' });

      const res = await request.delete(getDocumentUrl(dbName, urlColName, _id.toString()))
        .query({ skip: 10, 'sort[testValue]': -1, query: '{}' })
        .expect(302);

      const location = decodeURIComponent(res.headers.location);
      expect(location).to.contain('sort[testValue]=-1');
      expect(location).to.contain('skip=10');
      expect(location).to.contain('query={}');
    });
  });

  describe('PUT /db/<dbName>/<collection>/<document>', () => {
    it('should update the document', async () => {
      const _id = new ObjectId();
      await testCollection(db).insertOne({ _id, testValue: 'before' });

      await request.put(getDocumentUrl(dbName, urlColName, _id.toString()))
        .send({ document: `{_id:ObjectId("${_id}"),testValue:"after"}` })
        .expect(302);

      const result = await testCollection(db).findOne({ _id });
      expect(result.testValue).to.equal('after');
      await testCollection(db).deleteOne({ _id });
    });

    it('should preserve the collection view params in the redirect', async () => {
      const _id = new ObjectId();
      await testCollection(db).insertOne({ _id, testValue: 'before' });

      const res = await request.put(getDocumentUrl(dbName, urlColName, _id.toString()))
        .query({ skip: 10, 'sort[testValue]': -1 })
        .send({ document: `{_id:ObjectId("${_id}"),testValue:"after"}` })
        .expect(302);

      const location = decodeURIComponent(res.headers.location);
      expect(location).to.contain('sort[testValue]=-1');
      expect(location).to.contain('skip=10');
      await testCollection(db).deleteOne({ _id });
    });
  });

  describe('keeps whole-number doubles as doubles', () => {
    const kdtColName = `kdt-${caseToken}`;
    const kdtUrlColName = encodeURIComponent(kdtColName);
    const kdtCollection = () => db.db().collection(kdtColName);

    // Created through the app so its cached collection list (checked by the :collection param) knows it.
    before(() => request.post(`/db/${dbName}`).send({ collection: kdtColName }).expect(302));
    after(() => kdtCollection().drop().catch(() => {}));

    it('shows a whole-number double as Double() and other numbers as before (keep-double-type AC1)', async () => {
      const _id = new ObjectId();
      await kdtCollection().insertOne({
        _id,
        d: new Double(25),
        f: new Double(4.4),
        i: new Int32(7),
        l: Long.fromNumber(5),
        s: new BSONSymbol('x'),
        n: { d: new Double(3) },
        a: [new Double(1), 2.5],
      });
      try {
        const res = await request.get(getDocumentUrl(dbName, kdtUrlColName, _id.toString())).expect(200);
        const text = editorText(res.text);
        expect(text).to.contain('d: Double(\'25\')');
        expect(text).to.contain('d: Double(\'3\')');
        expect(text).to.contain('Double(\'1\')');
        expect(text).to.match(/\bi: 7,/);
        expect(text).to.match(/\bf: 4\.4,/);
        expect(text).to.match(/\bl: 5,/);
        expect(text).to.match(/\bs: 'x',/);
        expect(text).to.not.contain('NumberInt(');
        expect(text).to.not.contain('NumberLong(');
        expect(text).to.not.contain('value:');
      } finally {
        await kdtCollection().deleteOne({ _id });
      }
    });

    it('saving the unchanged editor text keeps doubles and integers (keep-double-type AC2)', async () => {
      const _id = new ObjectId();
      await kdtCollection().insertOne({
        _id, d: new Double(25), n: { d: new Double(3) }, a: [new Double(1)], i: new Int32(7), f: new Double(4.4),
      });
      try {
        const url = getDocumentUrl(dbName, kdtUrlColName, _id.toString());
        const res = await request.get(url).expect(200);
        await request.put(url).send({ document: editorText(res.text) }).expect(302);

        const result = await kdtCollection().findOne({
          _id,
          d: { $type: 'double' },
          'n.d': { $type: 'double' },
          'a.0': { $type: 'double' },
          i: { $type: 'int' },
          f: { $type: 'double' },
        });
        expect(result).to.not.equal(null);
      } finally {
        await kdtCollection().deleteOne({ _id });
      }
    });

    it('opens, saves and deletes a document whose _id is a whole-number double (keep-double-type AC3)', async () => {
      await kdtCollection().deleteOne({ _id: 379_001 });
      await kdtCollection().insertOne({ _id: new Double(379_001), v: 'before' });
      try {
        const url = `/db/${dbName}/${kdtUrlColName}/379001`;
        const res = await request.get(url).expect(200);
        expect(res.text).to.match(/<title>379001 - Mongo Express<\/title>/);
        expect(res.text).to.contain('Document 379001');
        expect(res.text).to.not.contain('[object Object]');

        await request.put(url).send({ document: editorText(res.text).replace('\'before\'', '\'after\'') }).expect(302);
        const saved = await kdtCollection().findOne({ $and: [{ _id: 379_001 }, { _id: { $type: 'double' } }], v: 'after' });
        expect(saved).to.not.equal(null);

        await request.delete(url).expect(302);
        expect(await kdtCollection().findOne({ _id: 379_001 })).to.equal(null);
      } finally {
        await kdtCollection().deleteOne({ _id: 379_001 });
      }
    });

    it('single-field route still returns plain values (keep-double-type AC4)', async () => {
      const _id = new ObjectId();
      await kdtCollection().insertOne({
        _id, d: new Double(25), l: Long.fromNumber(5), s: new BSONSymbol('x'), n: { d: new Double(3), l: Long.fromNumber(6) },
      });
      try {
        const base = getDocumentUrl(dbName, kdtUrlColName, _id.toString());

        const resD = await request.get(`${base}/d`).expect(200);
        expect(resD.body).to.equal(25);
        expect(resD.text).to.not.contain('low');
        expect(resD.text).to.not.contain('value');

        const resL = await request.get(`${base}/l`).expect(200);
        expect(resL.body).to.equal(5);
        expect(resL.text).to.not.contain('low');
        expect(resL.text).to.not.contain('value');

        const resN = await request.get(`${base}/n`).expect(200);
        expect(resN.body).to.eql({ d: 3, l: 6 });

        const resS = await request.get(`${base}/s`).expect(200);
        expect(resS.text).to.equal('x');
      } finally {
        await kdtCollection().deleteOne({ _id });
      }
    });
  });

  after(() => Promise.all([
    cleanAndCloseDb(db),
    close(),
  ]));
});
