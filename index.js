const express = require("express");
const cors = require("cors");
const app = express();
const jwt = require('jsonwebtoken'); //accessToken : 1
const cookieParser = require('cookie-parser');
const port = process.env.PORT || 5000;
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
require("dotenv").config();

app.use(cors({
  origin: 'http://localhost:5173', // frontend exact origin
  credentials: true
}));
app.use(express.json());
app.use(cookieParser());

var admin = require("firebase-admin");

var serviceAccount = require("./firebase_admin_key.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});



const logger = (req, res, next) => {
  console.log('inside the logger middleware');


  next();
}

const verifyToken = (req, res, next) => {
    const token = req?.cookies?.token;
  console.log('cookie', token);
  if (!token) {
    return res.status(401).send({ message: 'unauthorized access' })
  }
  jwt.verify(token, process.env.JWT_ACCESS_SECRET, (err, decoded) => {
    if (err) {
      return res.status(401).send({ message: 'unauthorized access' })
    }
    req.decoded = decoded;
   next();
   })

}

const verifyFirebaseToken = async(req, res, next) =>{
  const authHeader = req.headers?.authorization;
  console.log('firebase token', authHeader);
  const token = authHeader.split(' ')[1];
  if(!token){
    return res.status(401).send({message: 'unauthorized access'})
  }
  const userInfo = await admin.auth().verifyIdToken(token);
  console.log('inside token ', userInfo);
  req.tokenEmail = userInfo.email;
  next();
}


const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.jdtyh.mongodb.net/?appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});


async function run() {
  try {
    await client.connect();

    const jobsCollection = client.db("careerCode").collection("jobs");
    const applicationsCollection = client
      .db("careerCode")
      .collection("applications");



    // jwt token related api //accessToken : 2
    app.post('/jwt', async (req, res) => {
      const userInfo = req.body;

      const token = jwt.sign(userInfo, process.env.JWT_ACCESS_SECRET, { expiresIn: '2h' });

      res.cookie('token', token, {
        httpOnly: true,
        secure: false
      })

      res.send({ success: true })

    })


// job related apis
    app.get("/jobs", async (req, res) => {
      const email = req.query.email;
      const query = {};
      if (email) {
        query.hr_email = email;
      }

      const cursor = jobsCollection.find(query);
      const result = await cursor.toArray();
      res.send(result);
    });


    //
        app.get('/jobs/applications',verifyToken, async (req, res) => {
      const email = req.query.email;
      const query = { hr_email: email };
      const jobs = await jobsCollection.find(query).toArray();

      // should use aggregate to have optimum data fetching
      for (const job of jobs) {
        const applicationQuery = { jobId: job._id.toString() }
        const application_count = await applicationsCollection.countDocuments(applicationQuery)
        job.application_count = application_count;
      }
      res.send(jobs);

    })

    //

    app.get("/jobs/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const job = await jobsCollection.findOne(query);
      res.send(job);
    });

    // post a job

    app.post("/jobs", async (req, res) => {
      const newJob = req.body;
      console.log(newJob);
      const result = await jobsCollection.insertOne(newJob);
      res.send(result);
    });


    
    // job applications related apis
    app.get("/applications", logger,verifyFirebaseToken, async (req, res) => {
      const email = req.query.email;
      // console.log('inside', req.cookies);

      if(req.tokenEmail !== email){
        return res.status(403).send({message: ' forbidden access'})
      } 
      const query = {
        applicant: email,
      };
      const result = await applicationsCollection.find(query).toArray();

      // bad way to aggregate data
      for (const application of result) {
        const jobId = application.jobId;
        const jobQuery = { _id: new ObjectId(jobId) };
        const job = await jobsCollection.findOne(jobQuery);
        application.company = job.company;
        application.title = job.title;
        application.company_logo = job.company_logo;
      }

      res.send(result);
    });

    // app.get("/applications", async (req, res) => {
    //   const email = req.query.email;
    //   let query = {};

    //   if (email) {
    //     query = { applicant: email };
    //   }

    //   const result = await applicationsCollection.find(query).toArray();

    //   for (const application of result) {
    //     const job = await jobsCollection.findOne({
    //       _id: new ObjectId(application.jobId),
    //     });

    //     if (job) {
    //       application.company = job.company;
    //       application.title = job.title;
    //       application.company_logo = job.company_logo;
    //     }
    //   }

    //   res.send(result);
    // });

     
    
    app.get('/applications/job/:job_id', async (req, res) => {
      const job_id = req.params.job_id;
      // console.log(job_id);
      const query = { jobId: job_id }
      const result = await applicationsCollection.find(query).toArray();
      res.send(result);
    })

    app.post("/applications", async (req, res) => {
      const application = req.body;
      console.log(application);
      const result = await applicationsCollection.insertOne(application);
      res.send(result);
    });

      app.patch('/applications/:id', async (req, res) => {
      const id = req.params.id;
      const filter = { _id: new ObjectId(id) }
      const updatedDoc = {
        $set: {
          status: req.body.status
        }
      }

      const result = await applicationsCollection.updateOne(filter, updatedDoc)
      res.send(result);
    })

    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!",
    );
  } finally {
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Career Code is Cooking");
});

app.listen(port, () => {
  console.log(`Career Code server is running on port ${port}`);
});
