import { defineBackend } from '@aws-amplify/backend';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { ingestaDiaria } from './functions/ingesta-diaria/resource';

const backend = defineBackend({
  auth,
  data,
  ingestaDiaria,
});

// Textract y Bedrock no son recursos de Amplify: el permiso va a mano, acotado
// a las dos operaciones que la función usa.
backend.ingestaDiaria.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['textract:DetectDocumentText'],
    resources: ['*'],
  }),
);
backend.ingestaDiaria.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['bedrock:InvokeModel'],
    resources: [
      `arn:aws:bedrock:${backend.ingestaDiaria.stack.region}::foundation-model/amazon.nova-micro-v1:0`,
    ],
  }),
);
